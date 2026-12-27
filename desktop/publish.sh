#!/bin/bash
# Publish from a verified clean checkout. Do not replace assets of an existing release.
set -euo pipefail
cd "$(dirname "$0")"
tap=$(cd "$1" && pwd)
repo=723poil/homebrew-tap
version=$(node -p 'require("./package.json").version')
tag=forma-v$version
test "$2" = "$tag"
test -z "$(git status --porcelain)"
test -z "$(git -C "$tap" status --porcelain)"
test "$(git -C "$tap" rev-parse HEAD)" = "$(gh api "repos/$repo/commits/main" --jq .sha)"
test "$(git rev-parse HEAD)" = "$(gh api repos/723poil/forma/commits/main --jq .sha)"
node release.mjs "$tap"
assets=("dist/Forma-$version-arm64.dmg" "dist/Forma-$version-sources.zip")
verify() {
  local file actual
  for file in "${assets[@]}"; do
    actual=$(gh release view "$tag" -R "$repo" --json assets --jq ".assets[]|select(.name==\"$(basename "$file")\")|.digest")
    test "$actual" = "sha256:$(shasum -a 256 "$file" | cut -d' ' -f1)"
  done
}
if ! gh release view "$tag" -R "$repo" >/dev/null 2>&1; then
  gh release create "$tag" -R "$repo" --draft --target "$(git -C "$tap" rev-parse HEAD)" \
    --title "Forma $version" --notes-file dist/release.md "${assets[@]}"
fi
verify
if [[ "$(gh release view "$tag" -R "$repo" --json isDraft --jq .isDraft)" = true ]]; then
  gh release edit "$tag" -R "$repo" --draft=false --latest=false
fi
test "$(gh release view "$tag" -R "$repo" --json isDraft --jq .isDraft)" = false
verify
cp dist/forma.rb "$tap/Casks/forma.rb"
cp dist/forma.json "$tap/updates/forma.json"
git -C "$tap" add -- Casks/forma.rb updates/forma.json
if [[ "${GITHUB_ACTIONS:-}" = true ]]; then
  author="github-actions[bot]"
  email="41898282+github-actions[bot]@users.noreply.github.com"
else
  author=$(git config user.name)
  email=$(git config user.email)
  [[ "$email" = *@users.noreply.github.com ]]
fi
git -C "$tap" -c user.name="$author" -c user.email="$email" commit -m "Forma $version"
git -C "$tap" -c credential.helper= -c 'credential.helper=!gh auth git-credential' push origin HEAD:main
