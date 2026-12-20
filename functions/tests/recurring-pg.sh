#!/bin/sh
set -eu
if [ "$#" -eq 0 ]; then
  exec /usr/bin/env -i PATH=/usr/bin:/bin HOME=/var/empty LC_ALL=C TZ=UTC \
    /usr/bin/sandbox-exec -p '(version 1)(allow default)(deny network*)
      (allow network* (local unix-socket) (remote unix-socket))' \
    /bin/sh "$0" isolated "$(command -v node)"
fi
[ "$1" = isolated ] && [ "$HOME" = /var/empty ] || exit 1
node=$2
cd "$(dirname "$0")/../.."
umask 077
bin=/usr/local/opt/postgresql@15/bin
tmp=$(mktemp -d /private/tmp/trovio-pg.XXXXXXXX)
db=$tmp/data
sock=$tmp/socket
cleanup() {
  trap - EXIT HUP INT TERM
  if [ -f "$db/postmaster.pid" ]; then
    "$bin/pg_ctl" -D "$db" -m fast -w -t 20 stop || exit 1
  fi
  [ ! -e "$db/postmaster.pid" ] && [ -d "$tmp" ] || exit 1
  rm -rf -- "$tmp"
  [ ! -e "$tmp" ] && echo 'CLEAN private cluster and snapshot removed'
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
mkdir -p "$tmp/functions/scripts/lib" "$tmp/sql/findi" "$sock"
git rev-parse HEAD
git status --short -- functions/src functions/tsconfig.json functions/package.json sql/findi functions/scripts/lib/schema-migrations.mjs
[ -z "$(find functions/src ! -type d ! -name '*.ts' -print -quit)" ] || exit 1
cp -R functions/src "$tmp/functions/"
cp functions/package.json functions/tsconfig.json functions/tests/recurring-pg.mjs "$tmp/functions/"
cp functions/scripts/lib/schema-migrations.mjs "$tmp/functions/scripts/lib/"
cp sql/findi/[0-9]*.sql "$tmp/sql/findi/"
ln -s "$PWD/functions/node_modules" "$tmp/functions/node_modules"
diff -qr functions/src "$tmp/functions/src"
cd "$tmp/functions"
find src scripts ../sql package.json tsconfig.json -type f | sort | xargs shasum -a 256 > "$tmp/manifest"
shasum -a 256 < "$tmp/manifest"
grep -E '/(billing|billing-webhook|service|outbox|http)\.ts$' "$tmp/manifest"
"$node" node_modules/typescript/bin/tsc --version
"$node" node_modules/typescript/bin/tsc -p tsconfig.json
"$bin/postgres" --version
"$bin/initdb" -D "$db" --no-locale -E UTF8 -U fixture --auth-local=trust --auth-host=reject >/dev/null
cat >> "$db/postgresql.conf" <<CONF
listen_addresses = ''
port = 58473
unix_socket_directories = '$sock'
unix_socket_permissions = 0700
shared_buffers = '16MB'
max_connections = 12
CONF
"$bin/pg_ctl" -D "$db" -l "$tmp/postgres.log" -w -t 20 start || { tail -10 "$tmp/postgres.log"; exit 1; }
"$node" recurring-pg.mjs "$sock"
