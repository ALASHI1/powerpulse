# PowerPulse API server. Runs the same image locally (docker compose) and on Cloud Run.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

# Cloud Run sends traffic to $PORT (8080 by default).
ENV PORT=8080
EXPOSE 8080

# Collect static files for the Django admin at build time. No secrets are needed for this step.
RUN DJANGO_DEBUG=1 python manage.py collectstatic --noinput

# Run as a non-root user.
RUN useradd --create-home app && chown -R app /app
USER app

CMD ["sh", "-c", "python manage.py migrate --noinput && gunicorn powerpulse.wsgi:application --bind 0.0.0.0:${PORT} --workers 2 --access-logfile -"]
