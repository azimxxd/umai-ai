# Umai.AI Backend on AWS EC2

Reference runbook for deploying the FastAPI backend on an Ubuntu 24.04 EC2 instance
(e.g., `t3.small`) behind Caddy HTTPS reverse proxy.

Replace placeholder values (`<EC2_PUBLIC_IP>`, `<API_DOMAIN>`, `<SSH_KEY_PATH>`,
`<SECURITY_GROUP_ID>`) with your own infrastructure details.

| Component | Configuration |
|---|---|
| API | `https://<API_DOMAIN>` (`/api/health`) |
| Frontend | Vercel project (`frontend` root directory, env `NEXT_PUBLIC_API_URL`) |
| Service | `umai.service` (systemd), user `umai`, `uvicorn` on `127.0.0.1:8000`, `MemoryMax=700M` |
| Code / venv | `/opt/umai/app`, `/opt/umai/venv` |
| Data | `/var/lib/umai` — SQLite `umai.db` + `static/audio` (persists across redeploys) |
| Secrets | `/etc/umai.env` (root, `0600`): `JWT_SECRET`, `CORS_ORIGINS`, `LLM_PROVIDER` + provider API keys |
| HTTPS | System Caddy reverse proxy block for `<API_DOMAIN>` in `/etc/caddy/Caddyfile` |

SSH access:
```bash
ssh -i <SSH_KEY_PATH> ubuntu@<EC2_PUBLIC_IP>
```
Keep port 22 restricted to your temporary `/32` CIDR in `<SECURITY_GROUP_ID>` and remove the rule when finished.

## Redeploy backend

```bash
git archive HEAD backend | gzip > /tmp/umai-backend.tgz
scp -i <SSH_KEY_PATH> /tmp/umai-backend.tgz ubuntu@<EC2_PUBLIC_IP>:/tmp/
ssh -i <SSH_KEY_PATH> ubuntu@<EC2_PUBLIC_IP> \
  'sudo tar -xzf /tmp/umai-backend.tgz -C /opt/umai/app --strip-components=1 && sudo rm -rf /opt/umai/app/tests && sudo chown -R umai:umai /opt/umai/app && sudo -u umai /opt/umai/venv/bin/pip install -q -r /opt/umai/app/requirements.txt && sudo systemctl restart umai'
```

Never overwrite `/var/lib/umai` or `/etc/umai.env`: they hold user accounts, history, and the persistent `JWT_SECRET`.

## Redeploy frontend

```bash
cd frontend && npx vercel deploy --prod
```

## Nightly SQLite backup

`umai-backup.timer` runs nightly at 21:30 UTC (02:30 Almaty) and writes
`/var/lib/umai/backups/umai-YYYY-MM-DD.db` via `backend/backup_db.py` (SQLite online backup API +
`PRAGMA integrity_check`). Backups older than 14 days are rotated automatically.

Install or update:
```bash
scp -i <SSH_KEY_PATH> deploy/aws/umai-backup.* ubuntu@<EC2_PUBLIC_IP>:/tmp/
ssh -i <SSH_KEY_PATH> ubuntu@<EC2_PUBLIC_IP> \
  'sudo install -D -m 0755 /tmp/umai-backup.sh /opt/umai/deploy/umai-backup.sh && sudo install -m 0644 /tmp/umai-backup.service /tmp/umai-backup.timer /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now umai-backup.timer'
```

Manual backup: `sudo systemctl start umai-backup.service`.
Download a local copy:
```bash
scp -i <SSH_KEY_PATH> ubuntu@<EC2_PUBLIC_IP>:/var/lib/umai/backups/umai-YYYY-MM-DD.db .
```

Restore:
1. `sudo systemctl stop umai`
2. Copy the backup over `/var/lib/umai/umai.db` (owner `umai:umai`)
3. Remove stale `umai.db-wal` and `umai.db-shm`
4. `sudo systemctl start umai`

## Data retention

Generated TTS audio not referenced by any history entry is deleted after 48 hours
(`AUDIO_ORPHAN_HOURS`); pruning runs at startup and every 6 hours. Account deletion
(`POST /api/me/delete`, `POST /api/parent/delete-account`) removes the user, history,
reading sessions, and associated audio files.

## Operational notes

- Attach an Elastic IP and custom domain before production launch so instance restarts never invalidate `NEXT_PUBLIC_API_URL` or TLS certificates.
- Store off-host copies of `/var/lib/umai/backups/` (e.g., S3 with encryption at rest) for disaster recovery.
