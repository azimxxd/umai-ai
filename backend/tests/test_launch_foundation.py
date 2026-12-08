"""Regression checks for incorrect content, session access and reading data."""
from contextlib import closing
import unittest
from pathlib import Path
import sqlite3
import tempfile
from unittest.mock import AsyncMock, patch
from uuid import uuid4

from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

import auth
import main
from backup_db import backup_database
from config import Settings
from db import Base, get_db, migrate_launch_columns
from models import ReadingSession, User
from schemas import KeyTerm, LLMCorrection, LLMPedagogy, Question
from services.validation import drop_unanswerable_questions, validate_adaptation


class ValidationTests(unittest.TestCase):
    def test_number_substrings_and_independent_levels(self):
        for easy, very_easy in [("15 яблок.", "15 яблок."), ("Яблоки.", "5 яблок.")]:
            with self.subTest(easy=easy):
                issues = validate_adaptation("5 яблок.", LLMPedagogy(easy=easy, very_easy=very_easy), "ru")
                self.assertIn("numbers_lost", [issue.code for issue in issues])
        self.assertFalse(validate_adaptation("5 яблок.", LLMPedagogy(easy="5 яблок.", very_easy="5 яблок."), "ru"))
        # Thousands space normalization (e.g. 12000 <-> 12 000 in RU/KK textbooks)
        self.assertFalse(
            validate_adaptation(
                "Ұзындығы 12000 шақырым.",
                LLMPedagogy(easy="Ұзындығы 12 000 шақырым.", very_easy="Ол 12 000 шақырым."),
                "kk",
            )
        )
        # Structural page/task numbering is ignored while factual dates remain strictly required
        src_with_chrome = "120\n\n6-тапсырма. Мәтінді оқы.\n1. 1465 жылы Қазақ хандығы құрылды."
        self.assertFalse(
            validate_adaptation(
                src_with_chrome,
                LLMPedagogy(easy="1465 жылы Қазақ хандығы құрылды.", very_easy="Хандық 1465 жылы құрылды."),
                "kk",
            )
        )
        self.assertIn(
            "numbers_lost",
            [
                i.code
                for i in validate_adaptation(
                    src_with_chrome,
                    LLMPedagogy(easy="Қазақ хандығы ертеде құрылды.", very_easy="Хандық ертеде құрылды."),
                    "kk",
                )
            ],
        )

    def test_hallucinated_term_and_evidence_are_rejected(self):
        ped = LLMPedagogy(easy="Растение пьёт воду.", very_easy="Растение пьёт воду.",
            key_terms=[KeyTerm(term="телескоп", explanation="Прибор.")],
            questions=[Question(type="fact", question="Что пьёт?", answer="Воду", evidence="Растение ест песок.")])
        issues = validate_adaptation("Растение пьёт воду.", ped, "ru")
        self.assertEqual({issue.code for issue in issues}, {"term_not_in_source", "evidence_not_found"})
        self.assertTrue(all(issue.severity == "crit" for issue in issues))

    def test_broken_choice_question_is_dropped_not_the_lesson(self):
        src = "Вода кипит при 100 градусах."
        good = Question(type="fact", question="Что кипит?", answer="Вода.", options=["вода", "песок"], evidence=src)
        bad = Question(type="fact", question="При какой температуре?", answer="100 градусов Цельсия",
            options=["100°C", "90°C"], evidence=src)
        ped = drop_unanswerable_questions(LLMPedagogy(easy=src, very_easy=src, questions=[good, bad]))
        self.assertEqual([q.question for q in ped.questions], ["Что кипит?"])
        self.assertNotIn("options_missing_answer", [i.code for i in validate_adaptation(src, ped, "ru")])

    def test_drop_ungrounded_items_preserves_valid_lesson(self):
        from services.validation import drop_ungrounded_items

        src = "Солнце нагревает воду в морях и реках."
        ped = LLMPedagogy(
            easy="Солнце греет воду.",
            very_easy="Вода греется.",
            key_terms=[
                KeyTerm(term="Солнце", explanation="Звезда."),
                KeyTerm(term="марсоход", explanation="Выдуманный термин."),
            ],
            questions=[
                Question(type="fact", question="Что греет воду?", answer="Солнце", evidence=src),
                Question(type="cause", question="Откуда облака?", answer="Из пара", evidence="Несуществующая цитата."),
            ],
        )
        cleaned = drop_ungrounded_items(src, ped)
        self.assertEqual([t.term for t in cleaned.key_terms], ["Солнце"])
        self.assertEqual([q.question for q in cleaned.questions], ["Что греет воду?"])
        self.assertFalse(validate_adaptation(src, cleaned, "ru"))


class RateLimitTests(unittest.IsolatedAsyncioTestCase):
    async def test_rate_limited_model_hands_over_to_next_one_at_once(self):
        import httpx
        import openai
        from services import llm
        calls = []

        class FakeCompletions:
            async def create(self, model, **_):
                calls.append(model)
                if model == "big":
                    request = httpx.Request("POST", "https://example.test")
                    raise openai.RateLimitError("429", response=httpx.Response(429, request=request, headers={"retry-after": "30"}), body=None)
                message = type("M", (), {"content": '{"issues": []}'})
                return type("R", (), {"choices": [type("C", (), {"message": message})]})

        class FakeClient:
            def __init__(self, **kwargs):
                self.chat = type("Chat", (), {"completions": FakeCompletions()})

        with patch.object(openai, "AsyncOpenAI", FakeClient), \
             patch.object(llm.get_settings(), "hf_token", "x"), \
             patch.object(llm.get_settings(), "hf_model", "big"), \
             patch.object(llm.get_settings(), "hf_fallback_models", "small"):
            result = await llm._run_hf("s", "u", llm.LLMFaithCheck, 100, 0.0)
            self.assertEqual(result.issues, [])
            self.assertEqual(calls, ["big", "small"])
            calls.clear()
            await llm._run_hf("s", "u", llm.LLMFaithCheck, 100, 0.0, prefer_model="small")
            self.assertEqual(calls, ["small"])


class MigrationTests(unittest.TestCase):
    def test_backup_is_restorable_with_wal_and_does_not_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "original.db"
            destination = Path(directory) / "backup.db"
            with closing(sqlite3.connect(source)) as conn:
                conn.execute("PRAGMA journal_mode=WAL")
                conn.execute("CREATE TABLE lessons (id INTEGER PRIMARY KEY, title TEXT)")
                conn.execute("INSERT INTO lessons VALUES (1, 'Saved lesson')")
                conn.commit()
                backup_database(source, destination)
            with closing(sqlite3.connect(destination)) as restored:
                self.assertEqual(restored.execute("SELECT title FROM lessons").fetchone(), ("Saved lesson",))
                self.assertEqual(restored.execute("PRAGMA integrity_check").fetchone(), ("ok",))
            with self.assertRaises(FileExistsError):
                backup_database(source, destination)

    def test_production_requires_a_persistent_secret(self):
        for secret in ("", "short"):
            with self.assertRaises(RuntimeError):
                Settings(_env_file=None, umai_env="production", jwt_secret=secret).resolve_jwt_secret()
        secret = "x" * 64
        self.assertEqual(Settings(_env_file=None, umai_env="production", jwt_secret=secret).resolve_jwt_secret(), secret)

    def test_old_data_survives_and_migration_can_run_twice(self):
        engine = create_engine("sqlite://")
        with engine.begin() as conn:
            conn.execute(text("CREATE TABLE users (id INTEGER PRIMARY KEY, nick TEXT)"))
            conn.execute(text("INSERT INTO users VALUES (1, 'existing')"))
            conn.execute(text("CREATE TABLE reading_sessions (id INTEGER PRIMARY KEY, user_id INTEGER, wcpm FLOAT)"))
            conn.execute(text("INSERT INTO reading_sessions VALUES (1, 1, 70)"))
        migrate_launch_columns(engine)
        migrate_launch_columns(engine)
        with engine.connect() as conn:
            self.assertEqual(conn.execute(text("SELECT nick, child_session_version, parent_session_version FROM users")).one(), ("existing", 0, 0))
            self.assertEqual(conn.execute(text("SELECT wcpm, assessment_source, language, text_level, client_id FROM reading_sessions")).one(), (70, "legacy", "unknown", "unknown", None))
        engine.dispose()


class APITests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.user = User(nick="testkid", pin_hash=auth.hash_secret("1234"), parent_code_hash=auth.hash_secret("parent12"))
        self.db.add(self.user)
        self.db.commit()
        self.db.refresh(self.user)
        main.app.dependency_overrides[get_db] = lambda: self.db
        self.client = TestClient(main.app)
        self.child = {"Authorization": f"Bearer {auth.create_token(self.user)}"}
        self.parent = {"Authorization": f"Bearer {auth.create_parent_token(self.user)}"}
        auth._RECORDS.clear()

    def tearDown(self):
        self.client.close()
        main.app.dependency_overrides.clear()
        self.db.close()
        self.engine.dispose()

    def reading(self, **overrides):
        payload = dict(text_id=str(uuid4()), word_count=10, correct_words=8, missed_words=["корни"], duration_ms=60000,
            assessment_source="speech", language="ru", text_level="easy")
        payload.update(overrides)
        response = self.client.post("/api/reading-sessions", headers=self.child, json=payload)
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def test_self_report_and_legacy_never_inflate_accuracy(self):
        self.reading(assessment_source="self_report", correct_words=10)
        legacy = self.reading(assessment_source="legacy", correct_words=10)
        self.assertIsNone(legacy["wcpm"])
        self.assertIsNone(legacy["correct_words"])
        profile = self.client.get("/api/reading-profile", headers=self.parent)
        self.assertEqual(profile.status_code, 200)
        self.assertIsNone(profile.json()["accuracy"])
        screening = self.client.get("/api/parent/screening", headers=self.parent).json()
        self.assertEqual(screening["status"], "insufficient_data")
        self.assertEqual(screening["metrics"]["assessed_sessions"], 0)
        self.reading()
        profile = self.client.get("/api/reading-profile", headers=self.parent).json()
        self.assertEqual(profile["accuracy"], 80)
        self.assertEqual(profile["assessed_sessions_count"], 1)
        self.assertEqual(profile["sessions_count"], 3)

    def test_language_level_and_assessment_attempts_are_separate(self):
        page = str(uuid4())
        self.reading(text_id=page, correct_words=10, assessment_source="self_report")
        first = self.reading(text_id=page, trial_number=1)
        second = self.reading(text_id=page, trial_number=1)
        different_level = self.reading(text_id=page, text_level="very_easy", correct_words=5)
        self.assertEqual((first["trial_number"], second["trial_number"], different_level["trial_number"]), (1, 2, 1))
        self.reading(language="kk", text_level="very_easy", correct_words=4)
        profile = self.client.get("/api/reading-profile", headers=self.parent).json()
        self.assertEqual(profile["accuracy"], 40)
        self.assertEqual(profile["assessed_sessions_count"], 1)

    def test_retrying_same_delivery_creates_only_one_attempt(self):
        client_id = str(uuid4())
        page = str(uuid4())
        first = self.reading(client_id=client_id, text_id=page)
        replay = self.reading(client_id=client_id, text_id=page)
        self.assertEqual(first["id"], replay["id"])
        self.assertEqual(len(list(self.db.scalars(select(ReadingSession)))), 1)

    def test_pin_reset_revokes_child_and_keeps_parent_read_access(self):
        self.assertEqual(self.client.post("/api/parent/change-pin", headers=self.parent, json={"new_pin": "4321"}).status_code, 200)
        self.assertEqual(self.client.get("/api/me", headers=self.child).status_code, 401)
        self.assertEqual(self.client.get("/api/reading-profile", headers=self.parent).status_code, 200)
        self.assertEqual(self.client.put("/api/me", headers=self.parent, json={"name": "changed"}).status_code, 403)
        self.assertEqual(self.client.post("/api/auth/login", json={"nick": "testkid", "pin": "4321"}).status_code, 200)

    def test_parent_code_reset_revokes_old_token_and_returns_current_one(self):
        response = self.client.post("/api/parent/change-code", headers=self.parent, json={"new_code": "newcode12"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.client.get("/api/parent/overview", headers=self.parent).status_code, 401)
        fresh = {"Authorization": f"Bearer {response.json()['token']}"}
        self.assertEqual(self.client.get("/api/parent/overview", headers=fresh).status_code, 200)
        self.assertEqual(self.client.get("/api/me", headers=self.child).status_code, 200)

    def adapt_with(self, side_effect, faith=None):
        source = "У Маши 5 яблок."
        with patch.object(main.settings, "llm_provider", "hf"), \
             patch.object(main.llm, "check_faithfulness", AsyncMock(side_effect=faith or [[], []])), \
             patch.object(main.ocr, "extract_text_with_confidence", AsyncMock(return_value=(source, []))), \
             patch.object(main.llm, "correct_ocr", AsyncMock(return_value=LLMCorrection(language="ru", corrected_source=source))), \
             patch.object(main.llm, "adapt_pedagogy", AsyncMock(side_effect=side_effect)) as generate, \
             patch.object(main.tts, "synthesize_with_timings", AsyncMock(return_value=("", []))):
            response = self.client.post("/api/adapt", files={"file": ("page.png", b"test", "image/png")})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json(), generate.call_count

    def test_broken_quiz_question_is_dropped_and_lesson_stays_ready(self):
        broken = LLMPedagogy(easy="У Маши 5 яблок.", very_easy="У Маши 5 яблок.",
            questions=[Question(type="fact", question="Сколько яблок?", answer="5", options=["1", "2", "3"])])
        result, calls = self.adapt_with([broken])
        self.assertEqual(calls, 1)
        self.assertEqual(result["quality_status"], "ready")
        self.assertEqual(result["questions"], [])

    def test_unresolved_critical_errors_return_explicit_source_only(self):
        invalid = LLMPedagogy(easy="У Маши яблоки.", very_easy="У Маши яблоки.",
            questions=[Question(type="fact", question="Сколько яблок?", answer="5", options=["5", "2", "3"])])
        result, calls = self.adapt_with([invalid, invalid])
        self.assertEqual(calls, 2)
        self.assertEqual(result["quality_status"], "source_only")
        self.assertEqual(result["fallback_reason"], "quality_failed")
        self.assertEqual(result["questions"], [])
        self.assertEqual(result["flashcards"], [])

    def test_provider_failure_is_not_claimed_as_simplification(self):
        result, calls = self.adapt_with(HTTPException(502, "Provider unavailable"))
        self.assertEqual(calls, 1)
        self.assertEqual(result["quality_status"], "source_only")
        self.assertEqual(result["fallback_reason"], "provider_unavailable")

    def test_corrected_retry_can_be_served_as_ready(self):
        wrong = LLMPedagogy(easy="У Маши 15 яблок.", very_easy="У Маши 15 яблок.")
        good = LLMPedagogy(easy="У Маши 5 яблок.", very_easy="У Маши 5 яблок.")
        result, calls = self.adapt_with([wrong, good])
        self.assertEqual(calls, 2)
        self.assertEqual(result["quality_status"], "ready")
        self.assertIsNone(result["fallback_reason"])

    def test_fact_check_removes_wrong_explanation_and_term(self):
        from schemas import FaithIssue, KeyTerm
        draft = LLMPedagogy(
            easy="У Маши 5 яблок (это груши).", very_easy="У Маши 5 яблок.",
            key_terms=[KeyTerm(term="яблок", explanation="Яблоко это овощ."),
                       KeyTerm(term="Маши", explanation="Имя девочки.")])
        flagged = [FaithIssue(field="easy", quote="(это груши)", problem="wrong"),
                   FaithIssue(field="key_term", quote="Яблоко это овощ.", problem="wrong")]
        result, calls = self.adapt_with([draft, draft], faith=[flagged, flagged])
        self.assertEqual(calls, 2)
        self.assertEqual(result["levels"]["easy"], "У Маши 5 яблок.")
        self.assertEqual([t["term"] for t in result["key_terms"]], ["Маши"])
        self.assertEqual(result["quality_status"], "ready")

    def test_checked_text_skips_ocr(self):
        good = LLMPedagogy(easy="Сәлем, әлем.", very_easy="Сәлем, әлем.")
        ocr_mock = AsyncMock()
        with patch.object(main.settings, "llm_provider", "hf"), \
             patch.object(main.ocr, "extract_text_with_confidence", ocr_mock), \
             patch.object(main.llm, "check_faithfulness", AsyncMock(return_value=[])), \
             patch.object(main.llm, "adapt_pedagogy", AsyncMock(return_value=good)), \
             patch.object(main.tts, "synthesize_with_timings", AsyncMock(return_value=("", []))):
            response = self.client.post("/api/adapt", data={"text": "  Сәлем, әлем.  ", "language": "kk"})
            empty = self.client.post("/api/adapt", data={"text": "   "})
            nothing = self.client.post("/api/adapt", data={})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["language"], "kk")
        self.assertEqual(response.json()["corrected_source"], "Сәлем, әлем.")
        ocr_mock.assert_not_called()
        self.assertEqual(empty.status_code, 422)
        self.assertEqual(nothing.status_code, 422)

    def test_recognize_returns_text_for_review(self):
        with patch.object(main.settings, "llm_provider", "hf"), \
             patch.object(main.ocr, "extract_text_with_confidence", AsyncMock(return_value=("У Мащи 5 яблок.", ["Мащи", "груши"]))), \
             patch.object(main.llm, "correct_ocr", AsyncMock(return_value=LLMCorrection(language="ru", corrected_source="У Мащи 5 яблок."))):
            response = self.client.post("/api/recognize", files={"file": ("page.png", b"test", "image/png")})
            wrong_type = self.client.post("/api/recognize", files={"file": ("page.txt", b"x", "text/plain")})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {"text": "У Мащи 5 яблок.", "language": "ru", "suspicious_words": ["Мащи"]})
        self.assertEqual(wrong_type.status_code, 422)

    def test_register_requires_consent_and_records_it(self):
        body = {"nick": "newkid", "pin": "1111"}
        self.assertEqual(self.client.post("/api/auth/register", json=body).status_code, 422)
        created = self.client.post("/api/auth/register", json={**body, "consent": True})
        self.assertEqual(created.status_code, 201, created.text)
        user = self.db.scalar(select(User).where(User.nick == "newkid"))
        self.assertIsNotNone(user.consent_at)

    def test_child_deletes_account_with_pin_and_audio_goes_too(self):
        from models import HistoryItem
        page = str(uuid4())
        self.db.add(HistoryItem(user_id=self.user.id, adaptation_id=page, date="2026-12-08", language="ru",
            preview="x", result_json="{}"))
        self.db.commit()
        self.reading(text_id=page)
        with tempfile.TemporaryDirectory() as directory, patch.object(main.settings, "static_dir", Path(directory)):
            main.settings.audio_dir.mkdir()
            audio = main.settings.audio_dir / f"{page}.mp3"
            audio.write_bytes(b"x")
            wrong = self.client.post("/api/me/delete", headers=self.child, json={"pin": "9999"})
            self.assertEqual(wrong.status_code, 401)
            self.assertEqual(self.client.post("/api/me/delete", headers=self.child, json={"pin": "1234"}).status_code, 204)
            self.assertFalse(audio.exists())
        self.db.expire_all()
        self.assertIsNone(self.db.scalar(select(User).where(User.nick == "testkid")))
        self.assertEqual(list(self.db.scalars(select(ReadingSession))), [])
        self.assertEqual(self.client.get("/api/me", headers=self.child).status_code, 401)

    def test_parent_deletes_account_only_with_matching_nick(self):
        self.assertEqual(self.client.post("/api/parent/delete-account", headers=self.parent, json={"confirm_nick": "otherkid"}).status_code, 422)
        self.assertEqual(self.client.post("/api/parent/delete-account", headers=self.child, json={"confirm_nick": "testkid"}).status_code, 403)
        self.assertEqual(self.client.post("/api/parent/delete-account", headers=self.parent, json={"confirm_nick": "TestKid"}).status_code, 204)
        self.db.expire_all()
        self.assertIsNone(self.db.scalar(select(User).where(User.nick == "testkid")))

    def test_old_audio_is_pruned_unless_in_history(self):
        import os
        from models import HistoryItem
        from services.retention import prune_audio
        kept = str(uuid4())
        self.db.add(HistoryItem(user_id=self.user.id, adaptation_id=kept, date="d", language="ru", preview="x", result_json="{}"))
        self.db.commit()
        with tempfile.TemporaryDirectory() as directory:
            audio_dir = Path(directory)
            old, fresh = str(uuid4()), str(uuid4())
            for file_id in (kept, old, fresh):
                (audio_dir / f"{file_id}.mp3").write_bytes(b"x")
                (audio_dir / f"{file_id}.json").write_text("[]")
            for file_id in (kept, old):
                for suffix in (".mp3", ".json"):
                    os.utime(audio_dir / f"{file_id}{suffix}", (0, 0))
            (audio_dir / ".gitkeep").write_text("")
            self.assertEqual(prune_audio(audio_dir, self.db, max_age_hours=48), 2)
            self.assertEqual(sorted(p.name for p in audio_dir.iterdir()),
                sorted([".gitkeep", f"{kept}.mp3", f"{kept}.json", f"{fresh}.mp3", f"{fresh}.json"]))


    def test_kazakh_text_with_y_is_not_flagged_as_language_mix(self):
        src = "Су өзендер мен көлдерде болады. Күн суды жылытады."
        ped = LLMPedagogy(easy="Су жылынады. Бу жоғары көтеріледі. Бұлттар пайда болады.", very_easy="Су бу болады.")
        issues = validate_adaptation(src, ped, "kk")
        self.assertNotIn("language_mix", [issue.code for issue in issues])

    def test_term_check_accepts_kazakh_voicing_and_russian_inflection(self):
        issues = validate_adaptation(
            "Менің кітабым үстелде. Өзенде таза су ағып жатыр.",
            LLMPedagogy(
                easy="Кітап үстелде.",
                very_easy="Кітап бар.",
                key_terms=[KeyTerm(term="кітап", explanation="Оқулық")],
            ),
            "kk",
        )
        self.assertNotIn("term_not_in_source", [issue.code for issue in issues])

        ru_issues = validate_adaptation(
            "Круговорот воды на Земле.",
            LLMPedagogy(
                easy="Вода движется по кругу.",
                very_easy="Вода идёт.",
                key_terms=[KeyTerm(term="вода", explanation="Жидкость")],
            ),
            "ru",
        )
        self.assertNotIn("term_not_in_source", [issue.code for issue in ru_issues])

        hallucinated = validate_adaptation(
            "Круговорот воды на Земле.",
            LLMPedagogy(
                easy="Вода движется.",
                very_easy="Вода.",
                key_terms=[KeyTerm(term="марсоход", explanation="Аппарат")],
            ),
            "ru",
        )
        self.assertIn("term_not_in_source", [issue.code for issue in hallucinated])

    def test_remove_audio_blocks_path_traversal(self):
        from services.retention import remove_audio

        with tempfile.TemporaryDirectory() as root:
            root_path = Path(root)
            audio_dir = root_path / "audio"
            audio_dir.mkdir()
            secret = root_path / "outside.mp3"
            secret.write_bytes(b"keep")
            remove_audio(audio_dir, ["../outside", "sub/file", ".."])
            self.assertTrue(secret.exists())

    def test_lesson_completion_syncs_to_parent_overview_and_upserts(self):
        lesson_id = str(uuid4())
        r1 = self.client.post(
            "/api/lesson-completions",
            headers=self.child,
            json={
                "adaptation_id": lesson_id,
                "title": "Круговорот воды",
                "language": "ru",
                "correct_count": 2,
                "total_count": 3,
            },
        )
        self.assertEqual(r1.status_code, 200)

        r2 = self.client.post(
            "/api/lesson-completions",
            headers=self.child,
            json={
                "adaptation_id": lesson_id,
                "title": "Круговорот воды",
                "language": "ru",
                "correct_count": 3,
                "total_count": 3,
            },
        )
        self.assertEqual(r2.status_code, 200)

        overview = self.client.get("/api/parent/overview", headers=self.parent)
        self.assertEqual(overview.status_code, 200)
        body = overview.json()
        self.assertEqual(len(body["completed_lessons"]), 1)
        self.assertEqual(body["completed_lessons"][0]["adaptation_id"], lesson_id)
        self.assertEqual(body["completed_lessons"][0]["correct_count"], 3)
        self.assertEqual(body["completed_lessons"][0]["total_count"], 3)
        self.assertGreaterEqual(len(body["activity_dates"]), 1)

    def test_single_pass_tesseract_reconstruction_and_suspicious_words(self):
        from services.ocr import _reconstruct_from_tesseract_data

        data = {
            "text": ["Вода", "течёт", "в", "океан.", "", "Шумный", "дождь"],
            "conf": [95, 42, 99, 88, -1, 55, 92],
            "block_num": [1, 1, 1, 1, 1, 2, 2],
            "par_num": [1, 1, 1, 1, 1, 1, 1],
            "line_num": [1, 1, 2, 2, 2, 1, 1],
        }
        text, suspicious = _reconstruct_from_tesseract_data(data)
        self.assertEqual(text, "Вода течёт\nв океан.\n\nШумный дождь")
        self.assertEqual(suspicious, ["течёт", "Шумный"])

    def test_detect_language_heuristic_ignores_single_ocr_noise_in_long_ru(self):
        from services.llm import _detect_language_heuristic

        long_ru = "Вода на Земле постоянно движется по кругу и нагревается солнцем і возвращается назад."
        self.assertEqual(_detect_language_heuristic(long_ru), "ru")
        self.assertEqual(_detect_language_heuristic("Сәлем!"), "kk")
        self.assertEqual(_detect_language_heuristic("Су өзендер мен көлдерде болады."), "kk")

    def test_openai_provider_runs_unified_modern_pipeline(self):
        good = LLMPedagogy(easy="У Маши 5 яблок.", very_easy="У Маши 5 яблок.")
        with patch.object(main.settings, "llm_provider", "openai"), \
             patch.object(main.settings, "openai_api_key", "sk-test"), \
             patch.object(main.llm, "check_faithfulness", AsyncMock(return_value=[])), \
             patch.object(main.llm, "adapt_pedagogy", AsyncMock(return_value=good)), \
             patch.object(main.tts, "synthesize_with_timings", AsyncMock(return_value=("", []))):
            resp = self.client.post("/api/adapt", data={"text": "У Маши 5 яблок.", "language": "ru"})
        self.assertEqual(resp.status_code, 200, resp.text)
        body = resp.json()
        self.assertEqual(body["quality_status"], "ready")
        self.assertIsNone(body["fallback_reason"])
        self.assertEqual(body["levels"]["very_easy"], "У Маши 5 яблок.")

    def test_parent_screening_supports_kazakh_language(self):
        from services import screening

        screening.clear_cache()
        self.reading(text_id=str(uuid4()), correct_words=7)
        self.reading(text_id=str(uuid4()), correct_words=9)
        with patch.object(main.settings, "hf_token", ""), \
             patch.object(main.settings, "openai_api_key", ""), \
             patch.object(main.settings, "anthropic_api_key", ""), \
             patch.object(main.settings, "gemini_api_key", ""):
            resp = self.client.get("/api/parent/screening?lang=kk", headers=self.parent)
        self.assertEqual(resp.status_code, 200, resp.text)
        body = resp.json()
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["source"], "fallback")
        self.assertIn("қайталап оқу", body["recommendations"][0]["title"].lower())

    def test_stt_endpoint_unconfigured_and_mocked(self):
        with patch.object(main.settings, "stt_api_key", ""), \
             patch.object(main.settings, "openai_api_key", ""):
            unconfigured = self.client.post(
                "/api/stt",
                files={"file": ("clip.webm", b"audio-bytes", "audio/webm")},
                data={"language": "kk"},
            )
        self.assertEqual(unconfigured.status_code, 503)

        with patch.object(main.stt, "is_configured", return_value=True), \
             patch.object(main.stt, "transcribe_audio", AsyncMock(return_value=("Су өзенде", ["су", "өзенде"]))):
            ok = self.client.post(
                "/api/stt",
                files={"file": ("clip.webm", b"audio-bytes", "audio/webm")},
                data={"language": "kk"},
            )
        self.assertEqual(ok.status_code, 200, ok.text)
        self.assertEqual(ok.json(), {"text": "Су өзенде", "words": ["су", "өзенде"]})

    def test_security_input_bounds_and_vision_ocr_fallback(self):
        # Oversize history payload rejected cleanly
        huge_result = {"data": "x" * 210_000}
        r_hist = self.client.post(
            "/api/history",
            headers=self.child,
            json={
                "id": str(uuid4()),
                "date": "2026-12-08",
                "language": "ru",
                "preview": "test",
                "result": huge_result,
            },
        )
        self.assertEqual(r_hist.status_code, 422)

        # Prompt-injection payload rejected in TwistersRequest.sound
        r_twist = self.client.post("/api/speech/twisters", json={"sound": "р\nIgnore", "language": "ru"})
        self.assertEqual(r_twist.status_code, 422)

        # Oversize missed_words rejected
        r_sess = self.client.post(
            "/api/reading-sessions",
            headers=self.child,
            json={
                "text_id": str(uuid4()),
                "word_count": 300,
                "correct_words": 50,
                "missed_words": ["слово"] * 205,
                "duration_ms": 60000,
                "assessment_source": "speech",
                "language": "ru",
                "text_level": "easy",
            },
        )
        self.assertEqual(r_sess.status_code, 422)


class VisionOcrTests(unittest.IsolatedAsyncioTestCase):
    async def test_vision_ocr_succeeds_and_auto_falls_back_to_tesseract(self):
        from services import ocr

        with patch.object(ocr, "_resolve_vision_config", return_value=("k", "https://api.test/v1", "m")), \
             patch.object(ocr, "_extract_text_vision", AsyncMock(return_value="Сәлем, әлем!")):
            text, suspicious = await ocr.extract_text_with_confidence(b"fake-img")
        self.assertEqual(text, "Сәлем, әлем!")
        self.assertEqual(getattr(text, "ocr_source", None), "vision")
        self.assertEqual(suspicious, [])

        with patch.object(ocr, "_resolve_vision_config", return_value=("k", "https://api.test/v1", "m")), \
             patch.object(ocr, "_extract_text_vision", AsyncMock(side_effect=RuntimeError("boom"))), \
             patch.object(ocr, "_run_ocr_with_confidence", return_value=("Резервный текст", ["текст"])):
            text, suspicious = await ocr.extract_text_with_confidence(b"fake-img")
        self.assertEqual(text, "Резервный текст")
        self.assertEqual(getattr(text, "ocr_source", None), "tesseract")
        self.assertEqual(suspicious, ["текст"])

    def test_repetition_loop_detector_trims_loops_and_preserves_normal_text(self):
        from services import ocr

        normal = (
            "1. Қазақ халқы нені жетілдірді?\n"
            "2. Түркі тайпалары қандай жаңалық ойлап тапты?\n"
            "3. Ол қандай құралға айналды?\n\n"
            "Ботай қонысы Солтүстік Қазақстанда орналасқан."
        )
        cleaned_normal, trimmed_normal = ocr._detect_and_trim_repetition_loop(normal)
        self.assertFalse(trimmed_normal)
        self.assertEqual(cleaned_normal, normal)

        looped = (
            "6-тапсырма. Мәтінді оқы.\n\n"
            "Атқа міну мәдениетінің дамуына ықпал еткен тағы бір фактор – соғыс. Соғыс кезінде жылдамдық артты.\n\n"
            "Атқа міну мәдениетінің дамуына ықпал еткен тағы бір фактор – сауда. Сауда кезінде тасымал артты.\n\n"
            "Атқа міну мәдениетінің дамуына ықпал еткен тағы бір фактор – NFT. NFT жаңа деңгейге көтерді.\n\n"
            "Атқа міну мәдениетінің дамуына ықпал еткен тағы бір фактор – Web3. Web3 жаңа деңгейге көтерді."
        )
        cleaned_loop, trimmed_loop = ocr._detect_and_trim_repetition_loop(looped)
        self.assertTrue(trimmed_loop)
        self.assertIn("6-тапсырма", cleaned_loop)
        self.assertNotIn("NFT", cleaned_loop)
        self.assertNotIn("Web3", cleaned_loop)

    def test_prepare_vision_pages_splits_wide_spread_only(self):
        import io
        from PIL import Image
        from services import ocr

        spread_buf = io.BytesIO()
        Image.new("RGB", (1600, 900), color="white").save(spread_buf, format="JPEG")
        self.assertEqual(len(ocr._prepare_vision_pages(spread_buf.getvalue())), 2)

        single_buf = io.BytesIO()
        Image.new("RGB", (800, 1200), color="white").save(single_buf, format="JPEG")
        self.assertEqual(len(ocr._prepare_vision_pages(single_buf.getvalue())), 1)

    def test_spread_join_stitches_split_sentences_and_repairs_line_hyphens(self):
        from services import ocr

        p1 = "Атқа міну мәдениеті та-\nрихтан белгілі. «Ботай» қонысында"
        p2 = "жүргізілген қазба жұмыстары ер-тұрман мен үзеңгіні тапты."
        merged = ocr._join_spread_pages([p1, p2])
        self.assertIn("тарихтан белгілі.", merged)
        self.assertIn("«Ботай» қонысында жүргізілген", merged)
        self.assertIn("ер-тұрман", merged)

    async def test_tts_retries_transient_stream_failure(self):
        from services import tts

        attempts = 0

        class FakeCommunicate:
            def __init__(self, text, voice, boundary="WordBoundary"):
                pass

            async def stream(self):
                nonlocal attempts
                attempts += 1
                if attempts == 1:
                    raise ConnectionError("transient close 1006")
                yield {"type": "audio", "data": b"ID3-fake-mp3-bytes"}
                yield {"type": "WordBoundary", "text": "Сәлем", "offset": 0, "duration": 3_000_000}

        with tempfile.TemporaryDirectory() as directory:
            static_dir = Path(directory)
            with patch.object(tts.get_settings(), "static_dir", static_dir), \
                 patch.object(tts.edge_tts, "Communicate", FakeCommunicate), \
                 patch.object(tts.asyncio, "sleep", AsyncMock()):
                fid = uuid4()
                url, timings = await tts.synthesize_with_timings("Сәлем", "kk", fid)
                self.assertEqual(attempts, 2)
                self.assertEqual(url, f"/static/audio/{fid}.mp3")
                self.assertEqual(len(timings), 1)
                self.assertEqual(timings[0].word, "Сәлем")


class VisionPipelineIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        main.app.dependency_overrides[get_db] = lambda: self.db
        self.client = TestClient(main.app)
        auth._RECORDS.clear()

    def tearDown(self):
        self.client.close()
        main.app.dependency_overrides.clear()
        self.db.close()
        self.engine.dispose()

    def test_recognize_skips_llm_correct_ocr_for_vision_output(self):
        from services.ocr import OcrText

        correct_mock = AsyncMock()
        with patch.object(
            main.ocr,
            "extract_text_with_confidence",
            AsyncMock(return_value=(OcrText("Қазақстан тарихы. Ботай қонысы.", ocr_source="vision"), [])),
        ), patch.object(main.llm, "correct_ocr", correct_mock):
            resp = self.client.post("/api/recognize", files={"file": ("page.jpg", b"img", "image/jpeg")})
        self.assertEqual(resp.status_code, 200, resp.text)
        body = resp.json()
        self.assertEqual(body["language"], "kk")
        self.assertEqual(body["text"], "Қазақстан тарихы. Ботай қонысы.")
        self.assertEqual(body["suspicious_words"], [])
        correct_mock.assert_not_called()


class PedagogyDepthTests(unittest.TestCase):
    def test_reconcile_evidence_snaps_minor_ocr_diff_and_keeps_fabricated_rejected(self):
        from schemas import Question
        from services.validation import drop_ungrounded_items, reconcile_evidence

        src = (
            "Ботай қонысында жүргізілген қазба жұмыстары жылқының қазіргі Қазақстан аумағында қолға үйретілгенін дәлелдеді. "
            "Көшпенділер биік ер-тұрман мен үзеңгіні ойлап тапты."
        )
        ped = LLMPedagogy(
            easy="Ботай қонысында жылқы алғаш рет қолға үйретілді.",
            very_easy="Ботай қонысында жылқы үйретілді.",
            questions=[
                Question(
                    type="fact",
                    question="Жылқы қай жерде алғаш рет қолға үйретілді?",
                    answer="Ботай қонысында",
                    options=["Ботай қонысында", "Отырарда", "Түркістанда"],
                    evidence="Ботай қонысында жүргізілген қазба жұмыстары жылқының қолға уйретілгенін дәлелдеді.",
                ),
                Question(
                    type="cause",
                    question="Неліктен теңізде кеме жүрді?",
                    answer="Жел соқты",
                    evidence="Теңізде алып кемелер желмен жүзді.",
                ),
            ],
        )
        reconciled = reconcile_evidence(src, ped)
        cleaned = drop_ungrounded_items(src, reconciled)
        self.assertEqual(len(cleaned.questions), 1)
        self.assertEqual(
            cleaned.questions[0].evidence,
            "Ботай қонысында жүргізілген қазба жұмыстары жылқының қазіргі Қазақстан аумағында қолға үйретілгенін дәлелдеді.",
        )

    def test_apply_faith_fixes_removes_flagged_true_false_only(self):
        from schemas import FaithIssue, TrueFalseItem
        from services.validation import apply_faith_fixes

        ped = LLMPedagogy(
            easy="Солнце греет воду.",
            very_easy="Вода греется.",
            true_false=[
                TrueFalseItem(
                    statement="Солнце нагревает воду.",
                    is_true=True,
                    explanation="В тексте сказано, что солнце нагревает воду.",
                ),
                TrueFalseItem(
                    statement="Вода кипит при 500 градусах.",
                    is_true=True,
                    explanation="Вода закипает при 500 градусах.",
                ),
            ],
        )
        fixed, unresolved = apply_faith_fixes(
            ped,
            [FaithIssue(field="true_false", quote="500 градусах", problem="Source never says 500.")],
        )
        self.assertEqual(unresolved, 0)
        self.assertEqual([tf.statement for tf in fixed.true_false], ["Солнце нагревает воду."])


if __name__ == "__main__":
    unittest.main()
