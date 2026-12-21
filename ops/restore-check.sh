#!/bin/sh
set -eu
sha256sum -c "$1.sha256"
db="verify_$(date -u +%Y%m%d%H%M%S)_$$"
pg(){ docker compose exec -T postgres "$@"; }
pg createdb -U bitelens "$db"
trap 'pg dropdb -U bitelens "$db"' EXIT
pg pg_restore -U bitelens --exit-on-error --single-transaction -d "$db" < "$1"
pg psql -U bitelens -d "$db" -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM meals; SELECT count(*) FROM trackers; SELECT count(*) FROM users;'
