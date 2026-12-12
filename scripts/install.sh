#!/bin/sh
# One-command installer: downloads the latest release from GitHub Releases, verifies its SHA-256
# checksum and installs it. No telemetry, nothing but the release download is contacted.
#   sh install.sh            install the latest release
#   sh install.sh --dry-run  show what would be done (still reads the release list, installs nothing)
set -eu

# --- the only places that name the product and the repository ---------------------------------
APP_NAME="Nightshift"                 # ASSUMPTION: working name; must equal productName in app/tauri.conf.json
REPO="Nezeronxer/vibe-env"
# -----------------------------------------------------------------------------------------------

DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1

say()  { printf '%s\n' "$*"; }
step() { printf '\n[%s/4] %s\n' "$1" "$2"; }
die()  { printf 'error: %s\n' "$*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

case "$REPO" in
  *"<"*|*">"*|"") die "REPO is still a placeholder in this script. Set it to the real GitHub owner/name, or install by hand from the Releases page." ;;
esac
have curl || die "curl is required"
# https only, TLS 1.2+
curl_s() { curl --proto '=https' --tlsv1.2 "$@"; }

OS=$(uname -s)
MACHINE=$(uname -m)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/nightshift-install.XXXXXX")
MNT=""; STAGE=""; TARGET=""
cleanup() {
  if [ -n "$STAGE" ]; then
    # An interrupted upgrade must leave either the original app or a recoverable backup.
    if [ -d "$STAGE/previous.app" ] && [ ! -e "$TARGET" ] && [ ! -L "$TARGET" ]; then
      mv "$STAGE/previous.app" "$TARGET" || true
    fi
    if [ -d "$STAGE/previous.app" ]; then
      say "Previous version saved in $STAGE/previous.app" >&2
    else
      rm -R "$STAGE"
    fi
  fi
  if [ -n "$MNT" ]; then hdiutil detach -quiet "$MNT" || return 1; fi
  rm -R "$TMP"
}
trap cleanup EXIT
trap 'exit 1' INT TERM

# --- 1. find the latest release ---------------------------------------------------------------
step 1 "Looking up the latest release of $REPO"
API="https://api.github.com/repos/$REPO/releases/latest"
curl_s -fsSL -H 'Accept: application/vnd.github+json' "$API" -o "$TMP/release.json" || die "could not read $API (is there a published, non-draft release?)"
URLS=$(sed -n 's/.*"browser_download_url": *"\([^"]*\)".*/\1/p' "$TMP/release.json")
[ -n "$URLS" ] || die "the latest release has no assets"

# pick_asset <regex>: first release asset URL whose file name matches
pick_asset() { printf '%s\n' "$URLS" | grep -E "/${APP_NAME}[_-][^/]*$1\$" | head -n 1 || true; }

# --- decide what to install -------------------------------------------------------------------
KIND=""; ASSET=""
case "$OS" in
  Darwin)
    case "$MACHINE" in arm64|aarch64) ARCH=aarch64 ;; x86_64) ARCH=x64 ;; *) die "unsupported CPU: $MACHINE" ;; esac
    # one universal .dmg since 1.0.1; older releases have one per CPU
    KIND=dmg; ASSET=$(pick_asset "_universal\\.dmg"); [ -n "$ASSET" ] || ASSET=$(pick_asset "_$ARCH\\.dmg")
    ;;
  Linux)
    case "$MACHINE" in
      x86_64|amd64) DEB_ARCH=amd64; RPM_ARCH=x86_64; IMAGE_ARCH=amd64 ;;
      arm64|aarch64) DEB_ARCH=arm64; RPM_ARCH=aarch64; IMAGE_ARCH=aarch64 ;;
      *) die "No Linux package for $MACHINE. See README for building from source." ;;
    esac
    ID=""; ID_LIKE=""
    # shellcheck disable=SC1091
    [ -r /etc/os-release ] && . /etc/os-release
    FAMILY=" $ID $ID_LIKE "
    case "$FAMILY" in
      *" debian "*|*" ubuntu "*)                         KIND=deb ;;
      *" fedora "*|*" rhel "*|*" suse "*|*" opensuse "*) KIND=rpm ;;
      *)                                                 KIND=appimage ;;
    esac
    case "$KIND" in
      deb) ASSET=$(pick_asset "_$DEB_ARCH\\.deb") ;;
      rpm) ASSET=$(pick_asset "\\.$RPM_ARCH\\.rpm") ;;
      appimage) ASSET=$(pick_asset "_$IMAGE_ARCH\\.AppImage") ;;
    esac
    ;;
  *) die "unsupported OS: $OS (macOS and Linux only)" ;;
esac
[ -n "$ASSET" ] || die "no matching file ($KIND, $MACHINE) in the latest release"
FILE=${ASSET##*/}
say "Found $FILE"
if [ "$DRY_RUN" = 1 ]; then say "(dry run) would download, verify and install $FILE as $KIND"; exit 0; fi

# --- 2. download and verify the checksum ------------------------------------------------------
step 2 "Downloading $FILE and verifying its checksum"
curl_s -fL --progress-bar "$ASSET" -o "$TMP/$FILE" || die "download failed"
SUMS_URL=$(printf '%s\n' "$URLS" | grep -E '/SHA256SUMS$' | head -n 1 || true)
if [ -z "$SUMS_URL" ] && [ "${NIGHTSHIFT_SKIP_VERIFY:-0}" != 1 ]; then
  die "the release has no SHA256SUMS file; refusing to install an unverified file (set NIGHTSHIFT_SKIP_VERIFY=1 to override at your own risk)"
fi
if [ -z "$SUMS_URL" ]; then
  say "WARNING: NIGHTSHIFT_SKIP_VERIFY=1 - installing WITHOUT any checksum verification." >&2
fi
if [ -n "$SUMS_URL" ]; then
  curl_s -fsSL "$SUMS_URL" -o "$TMP/SHA256SUMS" || die "could not download SHA256SUMS"
  # exact match on the second field (the file name), optionally with the binary-mode "*" prefix
  WANT=$(awk -v f="$FILE" '$2 == f || $2 == "*" f { print $1; exit }' "$TMP/SHA256SUMS")
  [ -n "$WANT" ] || die "$FILE is not listed in SHA256SUMS"
  if have sha256sum; then GOT=$(sha256sum "$TMP/$FILE" | awk '{print $1}'); else GOT=$(shasum -a 256 "$TMP/$FILE" | awk '{print $1}'); fi
  [ "$WANT" = "$GOT" ] || die "checksum mismatch for $FILE - not installing"
  say "Checksum OK ($GOT)"
fi

# --- 3. install -------------------------------------------------------------------------------
step 3 "Installing"
case "$KIND" in
  dmg)
    mkdir -p "$TMP/mnt"
    hdiutil attach -nobrowse -readonly -quiet -mountpoint "$TMP/mnt" "$TMP/$FILE" || die "could not mount the disk image"
    MNT="$TMP/mnt"
    is_nightshift() {
      [ -d "$1" ] && [ ! -L "$1" ] &&
        [ "$(plutil -extract CFBundleIdentifier raw "$1/Contents/Info.plist" 2>/dev/null)" = dev.nightshift.app ]
    }
    APP="$MNT/$APP_NAME.app"
    is_nightshift "$APP" || die "expected a Nightshift application in the disk image"
    DEST=/Applications
    if [ ! -w "$DEST" ]; then DEST="$HOME/Applications"; mkdir -p "$DEST"; fi
    TARGET="$DEST/$APP_NAME.app"
    STAGE=$(mktemp -d "$DEST/.$APP_NAME.XXXXXX")
    ditto "$APP" "$STAGE/new.app" || die "could not copy the application"
    hdiutil detach -quiet "$MNT" || die "could not eject the disk image"
    MNT=""
    if [ -e "$TARGET" ] || [ -L "$TARGET" ]; then
      is_nightshift "$TARGET" || die "another file or application already occupies $TARGET"
      mv "$TARGET" "$STAGE/previous.app" || die "could not move the previous version"
    fi
    mv "$STAGE/new.app" "$TARGET" || die "could not put the new app in place"
    if [ -d "$STAGE/previous.app" ]; then rm -R "$STAGE/previous.app"; fi
    RUN="open \"$TARGET\""
    ;;
  appimage)
    BIN="$HOME/.local/bin"; DATA="${XDG_DATA_HOME:-$HOME/.local/share}"; APPS="$DATA/applications"
    mkdir -p "$BIN" "$APPS"
    LOWER=$(printf '%s' "$APP_NAME" | tr '[:upper:]' '[:lower:]')
    install -m 755 "$TMP/$FILE" "$BIN/$LOWER.AppImage"
    # The AppImage runtime can extract the bundled PNG without mounting or starting the UI.
    # Only use a verified AppImage. A missing icon in an older package must not block launch.
    ICON=applications-development
    if [ -n "$SUMS_URL" ] && [ "$(dd if="$BIN/$LOWER.AppImage" bs=1 skip=8 count=2 2>/dev/null)" = AI ] &&
       (cd "$TMP" && unset APPIMAGE_EXTRACT_AND_RUN && "$BIN/$LOWER.AppImage" --appimage-extract "$APP_NAME.png" >/dev/null 2>&1) &&
       [ -f "$TMP/squashfs-root/$APP_NAME.png" ]; then
      ICON_DIR="$DATA/icons/hicolor/512x512/apps"
      mkdir -p "$ICON_DIR"
      install -m 644 "$TMP/squashfs-root/$APP_NAME.png" "$ICON_DIR/$LOWER.png"
      ICON="$LOWER"
    fi
    cat > "$APPS/$LOWER.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=$APP_NAME
Comment=Run coding agents and review their changes
Icon=$ICON
Exec="$BIN/$LOWER.AppImage"
Terminal=false
Categories=Development;
EOF
    RUN="$BIN/$LOWER.AppImage   (or find $APP_NAME in the application menu)"
    case ":$PATH:" in *":$BIN:"*) : ;; *) say "note: $BIN is not in your PATH" ;; esac
    ;;
  deb|rpm)
    # a system package needs root; the script does not use sudo on its own
    mkdir -p "$HOME/Downloads"
    cp "$TMP/$FILE" "$HOME/Downloads/$FILE"
    if [ "$KIND" = deb ]; then CMD="sudo apt install \"$HOME/Downloads/$FILE\""
    elif have zypper; then CMD="sudo zypper install \"$HOME/Downloads/$FILE\""
    else CMD="sudo dnf install \"$HOME/Downloads/$FILE\""; fi
    say "Verified package saved to $HOME/Downloads/$FILE. Install it with:"
    say "  $CMD"
    RUN="$APP_NAME in the application menu (after the command above)"
    ;;
esac

# --- 4. done ----------------------------------------------------------------------------------
step 4 "Done"
say "Run: $RUN"
say "You also need your agent CLIs (Claude Code, Codex, ...) and git; $APP_NAME runs them, it does not ship them."
