# Umai backend on AWS EC2

Deployed 8 December 2026 to the existing EC2 `i-091058dde8e5add92` (`ap-southeast-2`,
t3.small, Ubuntu 24.04), shared with test-helper. Hackanotify was removed from this host.

| | |
|---|---|
| API | https://umai.3-25-121-107.sslip.io (`/api/health`) |
| Frontend | https://umai-ai.vercel.app (Vercel project `umai-ai`, env `NEXT_PUBLIC_API_URL`) |
| Service | `umai.service` (systemd), user `umai`, uvicorn on 127.0.0.1:8000, MemoryMax 700M |
| Code / venv | `/opt/umai/app`, `/opt/umai/venv` |
| Data | `/var/lib/umai` — SQLite `umai.db` + `static/audio` (survives redeploys) |
| Secrets | `/etc/umai.env` (root, 0600): `JWT_SECRET`, `CORS_ORIGINS`, `LLM_PROVIDER=hf` + `HF_BASE_URL/HF_TOKEN/HF_MODEL` |
| LLM | Groq (OpenAI-compatible) `openai/gpt-oss-120b`, fallback `gpt-oss-20b`; key shared with test-helper. HF account had no credits (402) on 8 Dec 2026 |
| HTTPS | system Caddy, block `umai.3-25-121-107.sslip.io` in `/etc/caddy/Caddyfile` |
| AWS CLI profile | `opportunity-radar` (`aws login --profile opportunity-radar`) |

SSH: `ssh -i ~/.ssh/opportunity-radar-aws -o UserKnownHostsFile=~/.ssh/opportunity-radar-aws-known-hosts ubuntu@3.25.121.107`.
Port 22 is open only to the owner's listed IP in security group `sg-04d28dd7bd8d6e971`;
add a temporary `/32` rule for your current IP and remove it after.

## Redeploy backend

```bash
git archive HEAD backend | gzip > /tmp/umai-backend.tgz
scp -i ~/.ssh/opportunity-radar-aws /tmp/umai-backend.tgz ubuntu@3.25.121.107:/tmp/
ssh ... 'sudo tar -xzf /tmp/umai-backend.tgz -C /opt/umai/app --strip-components=1 && sudo rm -rf /opt/umai/app/tests && sudo chown -R umai:umai /opt/umai/app && sudo -u umai /opt/umai/venv/bin/pip install -q -r /opt/umai/app/requirements.txt && sudo systemctl restart umai'
```

Never overwrite `/var/lib/umai` or `/etc/umai.env`: they hold the users and the JWT secret.

## Redeploy frontend

```bash
cd frontend && npx vercel deploy --prod
```

## Backup

`umai-backup.timer` runs every night at 21:30 UTC (02:30 Almaty) and writes
`/var/lib/umai/backups/umai-YYYY-MM-DD.db` through `backup_db.py` (SQLite backup API +
integrity check). Copies older than 14 days are deleted. Install or update:

```bash
scp -i ~/.ssh/opportunity-radar-aws deploy/aws/umai-backup.* ubuntu@3.25.121.107:/tmp/
ssh ... 'sudo install -D -m 0755 /tmp/umai-backup.sh /opt/umai/deploy/umai-backup.sh && sudo install -m 0644 /tmp/umai-backup.service /tmp/umai-backup.timer /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now umai-backup.timer'
```

Manual copy: `sudo systemctl start umai-backup.service`. Pull one to your machine:
`scp -i ~/.ssh/opportunity-radar-aws ubuntu@3.25.121.107:/var/lib/umai/backups/umai-YYYY-MM-DD.db .`
The copies live on the same disk as the database, so they protect against bad writes and
mistakes, not against losing the instance.

Restore: `sudo systemctl stop umai`, copy the backup over `/var/lib/umai/umai.db` (owner
`umai`), delete `umai.db-wal`/`umai.db-shm`, `sudo systemctl start umai`.

## Data retention

Generated audio not referenced by any history entry is deleted after 48 h
(`AUDIO_ORPHAN_HOURS`); the check runs at startup and every 6 h. Account deletion
(`POST /api/me/delete`, `POST /api/parent/delete-account`) removes the user, history,
reading sessions and their audio.

## Caveats

- The sslip.io hostname contains the public IP. EC2 stop/start changes it: then update the
  Caddy block, `NEXT_PUBLIC_API_URL` on Vercel, and this file (or attach an Elastic IP / real domain).
- AWS Free plan credits: $54.75 left on 8 Dec 2026, about $25/month for this instance.
