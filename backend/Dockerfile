FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
        tesseract-ocr \
        tesseract-ocr-kaz \
        tesseract-ocr-rus \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV UMAI_ENV=production DATA_DIR=/var/lib/umai STATIC_DIR=/var/lib/umai/static PYTHONUNBUFFERED=1

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY config.py main.py schemas.py db.py models.py auth.py auth_schemas.py parent.py parent_schemas.py ./
COPY backup_db.py ./
COPY services/ ./services/
COPY demo/ ./demo/

EXPOSE 8000

CMD uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips="${FORWARDED_ALLOW_IPS:-127.0.0.1}"
