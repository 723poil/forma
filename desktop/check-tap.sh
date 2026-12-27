#!/bin/bash
# Exercise only a disposable local tap and profile. Never replace an existing app.
set -euo pipefail
cd "$(dirname "$0")"
work=$(mktemp -d)
tap="forma-check-$$/local"
cask="$tap/forma"
export HOMEBREW_CACHE="$work/cache" XDG_CONFIG_HOME="$work/config" HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1
export FORMA_HOME="$work/profile"
bin="$(brew --prefix)/bin/forma"
if [[ -e "$bin" || -L "$bin" || -e "$(brew --caskroom)/forma" ]]; then
  echo '기존 forma 명령이나 Cask가 없는 환경에서 검사하세요.' >&2
  exit 1
fi
mkdir -p "$work/repo/Casks" "$work/Applications"
git init -q "$work/repo"
commit_cask() {
  git -C "$work/repo" add Casks
  git -C "$work/repo" -c user.name=Check -c user.email=check@example.org commit -qm "Check installer"
}
sed 's/^  version ".*"/  version "0.0.0"/' dist/forma.rb > "$work/repo/Casks/forma.rb"
commit_cask
brew tap "$tap" "file://$work/repo"
cleanup() {
  if [[ -d "$work/Applications/Forma.app" ]]; then brew uninstall --cask "$cask"; fi
  brew untap "$tap"
}
trap cleanup EXIT
brew trust --cask "$cask"
version=$(node -p 'require("./package.json").version')
cache_installer() {
  local cache
  cache=$(brew --cache --cask "$cask")
  mkdir -p "$(dirname "$cache")"
  cp "dist/Forma-$version-arm64.dmg" "$cache"
}
cache_installer
brew install --cask --appdir="$work/Applications" "$cask"
# Homebrew may quarantine the app until the user approves it in Finder.
# Compare the installation and symlink, and run the already tested local build.
installed="$work/Applications/Forma.app"
cli="dist/mac-arm64/Forma.app/Contents/Resources/runtime/forma"
verify_install() {
  test "$bin" -ef "$installed/Contents/Resources/runtime/forma"
  codesign --verify --deep --strict "$installed"
  diff --no-dereference -qr "dist/mac-arm64/Forma.app" "$installed"
}
verify_install
"$cli" set title --text 'Upgrade test'
cp "$FORMA_HOME/designs/workspace.json" "$work/before"
cp "$FORMA_HOME/forma.json" "$work/theme"
# A corrupt local download must not displace the working app.
echo invalid > "$work/invalid.dmg"
sed "s|^  url .*|  url \"file://$work/invalid.dmg\"|" dist/forma.rb > "$work/repo/Casks/forma.rb"
commit_cask
git -C "$(brew --repository "$tap")" pull --ff-only
if brew upgrade --cask --appdir="$work/Applications" "$cask" >"$work/rejected" 2>&1; then exit 1; fi
grep -Ei 'checksum|sha256' "$work/rejected" || { cat "$work/rejected"; exit 1; }
"$cli" get title | grep -q 'Upgrade test'
cmp "$FORMA_HOME/designs/workspace.json" "$work/before"
cp dist/forma.rb "$work/repo/Casks/"
commit_cask
git -C "$(brew --repository "$tap")" pull --ff-only
cache_installer
brew upgrade --cask --appdir="$work/Applications" "$cask"
verify_install
"$cli" get title | grep -q 'Upgrade test'
brew uninstall --cask "$cask"
cmp "$FORMA_HOME/designs/workspace.json" "$work/before"
cmp "$FORMA_HOME/forma.json" "$work/theme"
test ! -L "$bin"
echo "Forma Tap passed: $work"
