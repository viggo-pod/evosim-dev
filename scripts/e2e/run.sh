#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
cargo build --locked --manifest-path evosim-rust/Cargo.toml -p evosim-server -p evosim-fs-guard
npm run build --prefix packages/web
python3 scripts/e2e/waves.py "$@"
