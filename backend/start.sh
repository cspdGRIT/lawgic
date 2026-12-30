#!/bin/sh
set -e
echo "Running database migrations..."
alembic upgrade head
# A refused admin password must not take the API down — it's logged and skipped.
python seed_admin.py || echo "WARNING: admin account was not created or updated (see above)."
echo "Starting server..."
exec uvicorn app.main:app --host 0.0.0.0 --port 8000
