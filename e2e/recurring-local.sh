#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
umask 077
tmp=$(mktemp -d /private/tmp/trovio-e2e.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
trap 'exit 1' HUP INT TERM
node=$(command -v node)
browsers=$HOME/Library/Caches/ms-playwright
git rev-parse HEAD
git status --short -- src functions/src sql/findi
# Only the source preparation step sees the original source trees.
profile='(version 1)(allow default)
(deny network*)
(deny file-read-data (subpath "/Users") (subpath "/private/tmp") (subpath "/private/var/folders"))
(allow file-read-data (subpath "/System") (subpath "/Library") (subpath "/usr")
 (subpath "/bin") (subpath "/dev") (subpath "/private/etc")
 (subpath (param "WORK")) (literal (param "NODE"))
 (subpath (param "MODULES")) (subpath (param "FMODULES"))
 (subpath (param "BROWSERS")))
(deny file-read-data (literal (param "CANARY")))
(deny file-write* (subpath "/Users"))'
isolated() {
  rules=$1
  shift
  env -i PATH=/usr/bin:/bin HOME="$tmp" TMPDIR="$tmp" TZ=UTC NG_CLI_ANALYTICS=false CI=1 \
    PLAYWRIGHT_BROWSERS_PATH="$browsers" /usr/bin/sandbox-exec \
    -D WORK="$tmp" -D NODE="$node" -D BROWSERS="$browsers" -D CANARY="$tmp/canary" \
    -D MODULES="$root/node_modules" -D FMODULES="$root/functions/node_modules" \
    -D ROOT="$root" -p "$profile $rules" "$@"
}
root=$PWD
touch "$tmp/canary"
isolated '(allow file-read-data
  (literal (param "ROOT"))
  (literal (string-append (param "ROOT") "/e2e"))
  (literal (string-append (param "ROOT") "/functions"))
  (subpath (string-append (param "ROOT") "/src"))
  (subpath (string-append (param "ROOT") "/functions/src"))
  (subpath (string-append (param "ROOT") "/sql/findi"))
  (literal (string-append (param "ROOT") "/functions/scripts/lib/schema-migrations.mjs"))
  (literal (string-append (param "ROOT") "/e2e/recurring-local.mjs"))
  (literal (string-append (param "ROOT") "/e2e/recurring-snapshot.mjs"))
  (literal (string-append (param "ROOT") "/functions/tsconfig.json"))
  (literal (string-append (param "ROOT") "/functions/package.json"))
  (literal (string-append (param "ROOT") "/package.json"))
  (literal (string-append (param "ROOT") "/tsconfig.json"))
  (literal (string-append (param "ROOT") "/tsconfig.app.json"))
  (literal (string-append (param "ROOT") "/angular.json"))
  (literal (string-append (param "ROOT") "/server.ts")))' "$node" e2e/recurring-snapshot.mjs "$tmp"
cd "$tmp"
(
  cd functions
  find src scripts ../sql package.json tsconfig.json -type f | LC_ALL=C sort | xargs shasum -a 256 | shasum -a 256
)
isolated '' "$node" functions/node_modules/typescript/bin/tsc -p functions/tsconfig.json
isolated '' "$node" node_modules/@angular/cli/bin/ng.js build --configuration development --preserve-symlinks --progress=false > build.log
# Only the port owned by this test is allowed. Binding must succeed before Chromium starts.
isolated '(allow network-bind network-inbound (local ip "localhost:57829"))
 (allow network-outbound (remote ip "localhost:57829"))' "$node" e2e/recurring-local.mjs
