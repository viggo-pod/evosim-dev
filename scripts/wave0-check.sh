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

if ((${#missing[@]} > 0)); then
  for item in "${missing[@]}"; do
    printf 'missing: %s\n' "$item"
  done
  exit 1
fi

echo OK
