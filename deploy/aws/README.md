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

```bash
sudo -u umai /opt/umai/venv/bin/python /opt/umai/app/backup_db.py /var/lib/umai/umai.db /var/lib/umai/backups/umai-$(date +%F).db
```

No schedule is configured yet.

## Caveats

- The sslip.io hostname contains the public IP. EC2 stop/start changes it: then update the
  Caddy block, `NEXT_PUBLIC_API_URL` on Vercel, and this file (or attach an Elastic IP / real domain).
- AWS Free plan credits: $54.75 left on 8 Dec 2026, about $25/month for this instance.
