"""Select comparable automated assessments; completion is not accuracy."""


def comparable_sessions(sessions: list) -> list:
    measured = [
        row for row in sorted(sessions, key=lambda row: row.created_at)
        if row.assessment_source == "speech"
        and row.language in ("ru", "kk")
        and row.text_level in ("easy", "very_easy")
    ]
    if not measured:
        return []
    latest = measured[-1]
    return [
        row for row in measured
        if (row.language, row.text_level) == (latest.language, latest.text_level)
    ]
