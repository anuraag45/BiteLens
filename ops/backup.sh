#!/bin/sh
set -eu
umask 077
mkdir -p backups
target="backups/bitelens-$(date -u +%Y%m%dT%H%M%SZ).dump"
test ! -e "$target"
docker compose exec -T postgres pg_dump -U bitelens -Fc bitelens > "$target.part"
docker compose exec -T postgres pg_restore --list < "$target.part" >/dev/null
mv "$target.part" "$target"
sha256sum "$target" > "$target.sha256"
echo "$target"
