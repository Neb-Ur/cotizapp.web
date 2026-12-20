#!/bin/sh
# Standalone macOS regression. Compile only the local sources into a private cluster directory.
set -eu
if [ "$#" -eq 0 ]; then
  exec /usr/bin/env -i PATH=/usr/bin:/bin HOME=/var/empty LC_ALL=C TZ=UTC \
    /usr/bin/sandbox-exec -p '(version 1)(allow default)(deny network*)
      (allow network* (local unix-socket) (remote unix-socket))' \
    /bin/sh "$0" isolated "$(command -v node)" "$(command -v pg_config || true)"
fi
[ "$1" = isolated ] && [ "$HOME" = /var/empty ] || exit 1
node=$2
bin=/usr/local/opt/postgresql@15/bin
if [ ! -x "$bin/initdb" ] && [ -n "$3" ]; then bin=$("$3" --bindir); fi
[ -x "$bin/initdb" ] || exit 1
cd "$(dirname "$0")/.."
umask 077
tmp=$(mktemp -d /private/tmp/trovio-admin.XXXXXXXX)
cleanup() {
  trap - EXIT HUP INT TERM
  if [ -f "$tmp/db/postmaster.pid" ]; then
    "$bin/pg_ctl" -D "$tmp/db" -m fast -w stop || exit 1
  fi
  [ ! -e "$tmp/db/postmaster.pid" ] && rm -rf -- "$tmp"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
mkdir "$tmp/socket"
[ -z "$(find src ! -type d ! -name '*.ts' -print -quit)" ] || exit 1
cp -R src package.json tsconfig.json tests/billing-admin-pg.mjs "$tmp/"
ln -s "$PWD/node_modules" "$tmp/node_modules"
diff -qr src "$tmp/src"
cd "$tmp"
shasum -a 256 src/automotive/service.ts src/automotive/billing.ts billing-admin-pg.mjs
"$node" node_modules/typescript/bin/tsc -p tsconfig.json
"$bin/initdb" -D "$tmp/db" --no-locale -E UTF8 -U fixture --auth-local=trust --auth-host=reject >/dev/null
cat >> "$tmp/db/postgresql.conf" <<CONF
listen_addresses = ''
port = 58474
unix_socket_directories = '$tmp/socket'
unix_socket_permissions = 0700
shared_buffers = '16MB'
max_connections = 12
CONF
"$bin/pg_ctl" -D "$tmp/db" -l "$tmp/postgres.log" -w start
"$node" billing-admin-pg.mjs
