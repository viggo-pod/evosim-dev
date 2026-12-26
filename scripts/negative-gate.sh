#!/usr/bin/env bash
# Wave 0 negative gate.
# Plants a product source file that must fail the zero-contamination scan,
# then (when cargo-deny is installed) a temp deny config that must fail check.
# Probes are removed on exit. Does not modify the repo deny.toml.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

probe=""
tmpcfg=""

cleanup() {
  if [[ -n "${probe}" ]]; then
    rm -f -- "${probe}"
  fi
  if [[ -n "${tmpcfg}" ]]; then
    rm -f -- "${tmpcfg}"
  fi
}
trap cleanup EXIT

probe_dir="${root}/packages/web/src/lib/evosim/engine"
mkdir -p -- "${probe_dir}"
probe="$(mktemp --suffix=.ts --tmpdir="${probe_dir}" .wave0-neg.XXXXXX)"
probe_rel="${probe#"${root}/"}"

# Full import is assembled at runtime so this script does not contain it.
banned="$(printf '%s%s%s%s%s' '@' 'tagspaces' 'pro/' 'tagspaces' 'pro')"
printf "import '%s'\n" "${banned}" > "${probe}"

if ! grep -qF -- "${banned}" "${probe}"; then
  printf 'negative-scan: probe missing forbidden import\n'
  exit 1
fi

set +e
scan_out="$(bash scripts/check-tagspacespro.sh 2>&1)"
scan_code=$?
set -e

rm -f -- "${probe}"
probe=""

if [[ "${scan_code}" -ne 1 ]]; then
  printf 'negative-scan: expected exit 1, got %s\n' "${scan_code}"
  printf '%s\n' "${scan_out}"
  exit 1
fi

if ! printf '%s\n' "${scan_out}" | grep -F -q -- "${probe_rel}"; then
  printf 'negative-scan: exit 1 but probe was not reported\n%s\n' "${scan_out}"
  exit 1
fi

printf 'negative-scan: exit 1\n'

has_deny=0
if command -v cargo-deny >/dev/null 2>&1; then
  has_deny=1
elif command -v cargo >/dev/null 2>&1 && cargo deny --version >/dev/null 2>&1; then
  has_deny=1
fi

if [[ "${has_deny}" -ne 1 ]]; then
  printf 'cargo-deny-missing\n'
  exit 2
fi

lock="evosim-rust/Cargo.lock"
if [[ ! -f "${lock}" ]] || ! grep -qF 'name = "serde_json"' "${lock}"; then
  printf 'negative-deny: serde_json is not in %s\n' "${lock}"
  exit 1
fi

tmpcfg="$(mktemp)"
cp deny.toml "${tmpcfg}"

banned_crate="$(printf '%s%s' 'tagspaces' 'pro')"
old_name="name = \"${banned_crate}\""
if ! grep -qF -- "${old_name}" "${tmpcfg}"; then
  printf 'negative-deny: bans.deny entry not found in config copy\n'
  exit 1
fi

sed -i "s/name = \"${banned_crate}\"/name = \"serde_json\"/" "${tmpcfg}"

if grep -qF -- "${old_name}" "${tmpcfg}"; then
  printf 'negative-deny: failed to retarget bans.deny\n'
  exit 1
fi
if ! grep -qF 'name = "serde_json"' "${tmpcfg}"; then
  printf 'negative-deny: serde_json ban missing from temp config\n'
  exit 1
fi

set +e
if command -v cargo-deny >/dev/null 2>&1; then
  deny_out="$(cargo-deny --manifest-path evosim-rust/Cargo.toml --locked --target "$(rustc -vV | sed -n 's/^host: //p')" --all-features --config "${tmpcfg}" check bans 2>&1)"
  deny_code=$?
else
  deny_out="$(cargo deny --manifest-path evosim-rust/Cargo.toml --locked --target "$(rustc -vV | sed -n 's/^host: //p')" --all-features --config "${tmpcfg}" check bans 2>&1)"
  deny_code=$?
fi
set -e

rm -f -- "${tmpcfg}"
tmpcfg=""

if [[ "${deny_code}" -eq 0 ]] || ! grep -Eq 'error\[banned\].*serde_json' <<<"${deny_out}"; then
  printf 'negative-deny: expected a ban failure, got %s\n%s\n' "${deny_code}" "${deny_out}"
  exit 1
fi

printf 'negative-deny: exit %s\n' "${deny_code}"
exit 0
