#!/usr/bin/env bash
# Fail if product source mentions proprietary TagSpaces add-ons.
# Needles are built at runtime so this file does not contain them.
# Policy specs, markdown, and attribution files name the exclusion on
# purpose and are not treated as tracked-looking product source.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

required=(
  LICENSE
  NOTICE
  THIRD_PARTY_LICENSES/knovum-MIT.txt
  THIRD_PARTY_LICENSES/spacedrive-Apache-2.0.txt
  THIRD_PARTY_LICENSES/mind-map-MIT.txt
  THIRD_PARTY_LICENSES/tagspaces-AGPL-3.0.txt
  THIRD_PARTY_LICENSES/tagspaces-MIT-packages.txt
)

for rel in "${required[@]}"; do
  if [[ ! -f "$rel" ]]; then
    printf '%s\n' "$rel"
    exit 1
  fi
done

if ! grep -q -F "Spacedrive Technology Inc." NOTICE; then
  printf '%s\n' "NOTICE"
  exit 1
fi

needles=(
  "$(printf '%s%s' 'tagspaces' 'pro/')"
  "$(printf '%s%s%s%s%s' '@' 'tagspaces' 'pro/' 'tagspaces' 'pro')"
  "$(printf '%s%s%s%s' '@' 'tagspaces' 'pro/' 'extensions')"
  "$(printf '%s%s' '@tagspaces/tagspaces-' 'pro-')"
  "$(printf '%s%s' 'src/renderer/' 'pro/index.ts')"
  "$(printf '%s%s' 'src/renderer/services/' 'iap.ts')"
  "$(printf '%s%s' 'Pro.' 'Perspectives')"
  "$(printf '%s%s' 'Pro.' 'contextProviders')"
  "$(printf '%s%s' 'Pro.' 'UI')"
  "$(printf '%s%s' 'Pro.' 'exportAsCsv')"
)

patfile="$(mktemp)"
trap 'rm -f "$patfile"' EXIT
printf '%s\n' "${needles[@]}" > "$patfile"

skip_path() {
  local rel="$1"
  case "$rel" in
    docs|docs/*|openspec|openspec/*|THIRD_PARTY_LICENSES|THIRD_PARTY_LICENSES/*)
      return 0
      ;;
    LICENSE|NOTICE|scripts/check-tagspacespro.sh)
      return 0
      ;;
    *.md)
      return 0
      ;;
  esac
  return 1
}

while IFS= read -r -d '' path; do
  rel="${path#./}"
  if skip_path "$rel"; then
    continue
  fi
  if [[ -d "$path" ]]; then
    probe="${rel}/"
  else
    probe="$rel"
  fi
  if printf '%s\n' "$probe" | grep -F -q -f "$patfile"; then
    printf '%s\n' "$rel"
    exit 1
  fi
  if [[ -f "$path" ]] && grep -I -F -q -f "$patfile" -- "$path"; then
    printf '%s\n' "$rel"
    exit 1
  fi
done < <(find . \
  -path './.git' -prune -o \
  -path './node_modules' -prune -o \
  -path './evosim-rust/target' -prune -o \
  -path './packages/web/node_modules' -prune -o \
  -path './packages/web/dist' -prune -o \
  -path './target' -prune -o \
  -path './dist' -prune -o \
  -print0)

printf 'OK\n'
