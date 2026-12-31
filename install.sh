#!/bin/bash
# Build locally with an existing native Node, or a temporary, checksum-pinned one.
set -euo pipefail
cd "$(dirname "$0")"
if [[ $# -gt 1 || ( $# -eq 1 && ${1:-} != --verify ) ]]; then
  echo "Usage: bash install.sh [--verify]" >&2
  exit 2
fi
if [[ "$(uname -s)" != Darwin ]] || (( $(sw_vers -productVersion | cut -d. -f1) < 13 )); then
  echo "ModelDesk needs macOS 13 or later and a logged-in desktop session." >&2
  exit 1
fi
if [[ "$EUID" == 0 ]]; then
  echo "Run as your desktop user, without sudo." >&2
  exit 1
fi
if [[ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" == 1 ]]; then
  arch=arm64
  digest=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14
else
  arch=x64
  digest=584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272
fi
# Keep the installer copy out of the checkout, where macOS can index it
# as a second application. Only remove this run's private staging folder.
tmp=$(mktemp -d "${TMPDIR:-/tmp}/modeldesk-install.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
if ! command -v npm >/dev/null || ! command -v node >/dev/null ||
   ! node -e 'const [major,minor]=process.versions.node.split(".").map(Number);
     process.exit(process.arch === process.argv[1] && (major>22 || (major===22 && minor>=12)) ? 0 : 1)' "$arch"; then
  version=v24.24.0
  archive="node-$version-darwin-$arch"
  echo "Downloading the temporary Node.js $version build tool for $arch..."
  curl --fail --silent --show-error --location --retry 3 --proto '=https' \
    "https://nodejs.org/dist/$version/$archive.tar.gz" -o "$tmp/node.tar.gz"
  (cd "$tmp" && printf '%s  node.tar.gz\n' "$digest" | shasum -a 256 -c -)
  tar -xzf "$tmp/node.tar.gz" -C "$tmp"
  export PATH="$tmp/$archive/bin:$PATH"
fi

echo "Building ModelDesk for $arch with Node $(node -v)..."
node scripts/ensure-kicad.cjs
npm ci --include=dev --include=optional --no-fund --no-audit
if [[ "${1:-}" == --verify ]]; then npm run verify; fi
export MODELDESK_INSTALL_BUILD_DIR="$tmp/build"
npm run package
node scripts/install-mac.cjs "$@"
