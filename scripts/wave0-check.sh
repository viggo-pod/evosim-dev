#!/usr/bin/env bash
# Wave 0 gate. Sibling scripts are optional until they exist.
# Prints OK, or names each missing/failed item and exits 1.
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

missing=()

if [[ -f scripts/check-tagspacespro.sh ]]; then
  if ! bash scripts/check-tagspacespro.sh; then
    missing+=("scripts/check-tagspacespro.sh")
  fi
fi

if [[ -f scripts/openspec-strict-check.mjs ]]; then
  if ! node scripts/openspec-strict-check.mjs; then
    missing+=("scripts/openspec-strict-check.mjs")
  fi
fi

cargo_file="evosim-rust/Cargo.toml"
literals=(
  rmcp
  lancedb
  ts-rs
  schemars
  globset
  sha2
  jsonschema
  tokio-util
  'rust-version = "1.95"'
)

if [[ ! -f "$cargo_file" ]]; then
  missing+=("$cargo_file")
else
  for lit in "${literals[@]}"; do
    if ! grep -qF -- "$lit" "$cargo_file"; then
      missing+=("${cargo_file}: ${lit}")
    fi
  done
fi

if [[ ! -f deny.toml ]]; then
  missing+=("deny.toml")
fi

paths=(
  "packages/web/src/vendor-agpl/tagspaces-core/README.md"
  "packages/web/src/vendor-mit/mind-map/README.md"
  "packages/web/src/lib/evosim/strategy.ts"
  "evosim-rust/evosim-actions/src/strategy.rs"
)
for p in "${paths[@]}"; do
  if [[ ! -e "$p" ]]; then
    missing+=("$p")
  fi
done

check_literals() {
  local file="$1"
  shift
  if [[ ! -f "$file" ]]; then
    missing+=("$file")
    return 0
  fi
  local lit
  for lit in "$@"; do
    if ! grep -qF -- "$lit" "$file"; then
      missing+=("${file}: ${lit}")
    fi
  done
}

check_literals "evosim-rust/evosim-mcp-gateway/Cargo.toml" rmcp
check_literals "evosim-rust/evosim-vector-index/Cargo.toml" lancedb
check_literals "evosim-rust/evosim-actions/Cargo.toml" ts-rs schemars
check_literals "packages/web/package.json" \
  "@tagspaces/tagspaces-common" \
  "@tagspaces/tagspaces-search"

web_lock="packages/web/package-lock.json"
if [[ ! -f "$web_lock" ]]; then
  missing+=("$web_lock")
else
  pro_scope="$(printf '%s%s%s' '@' 'tagspaces' 'pro/')"
  if grep -qF -- "$pro_scope" "$web_lock"; then
    missing+=("${web_lock}: contains forbidden scope")
  fi
fi

if [[ ! -f scripts/run-openspec.sh ]]; then
  missing+=("scripts/run-openspec.sh")
fi

if ((${#missing[@]} > 0)); then
  for item in "${missing[@]}"; do
    printf 'missing: %s\n' "$item"
  done
  exit 1
fi

echo OK
