#!/bin/sh
# Offline asset selection with both architectures present in one release.
set -eu
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -R "$work"' EXIT
cat >"$work/uname" <<'SH'
#!/bin/sh
case "$1" in -s) echo "$SYSTEM" ;; -m) echo "$CPU" ;; *) exit 1 ;; esac
SH
cat >"$work/curl" <<'SH'
#!/bin/sh
while [ "$#" -gt 1 ] && [ "$1" != -o ]; do shift; done
[ "$1" = -o ] || exit 1
case "$2" in
  */SHA256SUMS)
    printf '%s  %s\n' ddee93529a474190f62ccda48be9a4a460f386098b1751d8f0baf4509900edb7 "${ASSET_NAME:?}" >"$2"
    exit 0 ;;
  */release.json) ;;
  *) printf '%s' "${PAYLOAD:-Nightshift installer test}" >"$2"; exit 0 ;;
esac
echo '"browser_download_url": "https://example.invalid/SHA256SUMS"' >"$2"
for suffix in _universal.dmg _amd64.deb _arm64.deb .x86_64.rpm .aarch64.rpm _amd64.AppImage _aarch64.AppImage; do
  if [ "${NO_ARM_IMAGE:-0}" = 1 ] && [ "$suffix" = _aarch64.AppImage ]; then continue; fi
  printf '"browser_download_url": "https://example.invalid/Nightshift_2.0.1%s"\n' "$suffix"
done >>"$2"
SH
chmod +x "$work/uname" "$work/curl"
export PATH="$work:$PATH" HOME="$work/test home" TMPDIR="$work"
mkdir -p "$HOME/Applications"
test_dest="    DEST=\"\$HOME/Applications\""
sed -e "s|/etc/os-release|$work/os-release|g" -e "s|^    DEST=/Applications$|$test_dest|" install.sh >"$work/install"
grep -Fqx "$test_dest" "$work/install"
check() {
  printf 'ID=%s\n' "$3" >"$work/os-release"
  message=$(SYSTEM=$1 CPU=$2 sh "$work/install" --dry-run)
  printf '%s\n' "$message" | grep -F "Found Nightshift_2.0.1$4"
}
check Darwin arm64 apple _universal.dmg
check Darwin x86_64 apple _universal.dmg
check Linux amd64 ubuntu _amd64.deb
check Linux aarch64 debian _arm64.deb
check Linux x86_64 fedora .x86_64.rpm
check Linux arm64 rhel .aarch64.rpm
check Linux x86_64 arch _amd64.AppImage
check Linux arm64 arch _aarch64.AppImage
check Linux aarch64 generic _aarch64.AppImage
if NO_ARM_IMAGE=1 SYSTEM=Linux CPU=aarch64 sh "$work/install" --dry-run >"$work/log" 2>&1; then exit 1; fi
grep -q 'no matching file' "$work/log"
echo 'PASS no wrong-architecture fallback'

export SYSTEM=Linux CPU=x86_64 ASSET_NAME=Nightshift_2.0.1_amd64.AppImage
unset XDG_DATA_HOME
if PAYLOAD=damaged sh "$work/install" >"$work/log" 2>&1; then exit 1; fi
grep -q 'checksum mismatch' "$work/log"
test ! -e "$HOME/.local/bin/nightshift.AppImage"
sh "$work/install" >"$work/log"
test -x "$HOME/.local/bin/nightshift.AppImage"
grep -Fqx "Exec=\"$HOME/.local/bin/nightshift.AppImage\"" "$HOME/.local/share/applications/nightshift.desktop"
grep -Fqx "Icon=applications-development" "$HOME/.local/share/applications/nightshift.desktop"
XDG_DATA_HOME="$HOME/custom data" sh "$work/install" >"$work/log"
test -s "$HOME/custom data/applications/nightshift.desktop"
echo 'PASS checksum failure stops installation, verified AppImage and desktop entry'

# Fake a mounted image and a failing rename. No real DMG or installed application is touched.
cat >"$work/hdiutil" <<'SH'
#!/bin/sh
if [ "$1" = attach ]; then
  while [ "$1" != -mountpoint ]; do shift; done
  mkdir -p "$2/Nightshift.app/Contents"
  echo dev.nightshift.app >"$2/Nightshift.app/Contents/Info.plist"
  echo new >"$2/Nightshift.app/version"
fi
SH
cat >"$work/plutil" <<'SH'
#!/bin/sh
cat "$4"
SH
cat >"$work/ditto" <<'SH'
#!/bin/sh
cp -R "$1" "$2"
SH
real_mv=$(command -v mv)
export real_mv
cat >"$work/mv" <<'SH'
#!/bin/sh
case "$1" in */new.app) if [ "${FAIL_MOVE:-0}" = 1 ]; then exit 1; fi ;; esac
exec "$real_mv" "$@"
SH
chmod +x "$work/hdiutil" "$work/plutil" "$work/ditto" "$work/mv"
export SYSTEM=Darwin CPU=arm64 ASSET_NAME=Nightshift_2.0.1_universal.dmg
target="$HOME/Applications/Nightshift.app"
sh "$work/install" >"$work/log"
echo old >"$target/version"
if FAIL_MOVE=1 sh "$work/install" >"$work/log" 2>&1; then exit 1; fi
grep -q 'could not put the new app' "$work/log"
test "$(cat "$target/version")" = old
sh "$work/install" >"$work/log"
test "$(cat "$target/version")" = new
echo other.app >"$target/Contents/Info.plist"
if sh "$work/install" >"$work/log" 2>&1; then exit 1; fi
grep -q 'another file or application' "$work/log"
test "$(cat "$target/Contents/Info.plist")" = other.app
echo 'PASS fresh macOS install, rollback, update and unrelated app protection'
