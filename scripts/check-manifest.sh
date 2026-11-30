#!/usr/bin/env bash
# The checks Bitfocus's shared module workflow makes, without its repository-name rule (see docs/ci.md).
set -euo pipefail
m=companion/manifest.json
jq -e '.id == "stagerage"' "$m" >/dev/null || { echo "manifest id must be stagerage"; exit 1; }
jq -e '.products | arrays and length > 0' "$m" >/dev/null || { echo "manifest products list is empty"; exit 1; }
jq -e '.runtime.apiVersion == "0.0.0"' "$m" >/dev/null || { echo "runtime.apiVersion must stay 0.0.0"; exit 1; }
jq -e '.version == "0.0.0"' "$m" >/dev/null || { echo "manifest version must stay 0.0.0 (the build fills it in)"; exit 1; }
case "$(jq -r '.runtime.type' "$m")" in node22|node26) ;; *) echo "unsupported runtime.type"; exit 1 ;; esac
jq -e '.license == "MIT"' "$m" >/dev/null || { echo "manifest licence must be MIT"; exit 1; }
[ "$(jq -r .license package.json)" = MIT ] || { echo "package.json licence must be MIT"; exit 1; }
grep -q '^MIT License' LICENSE || { echo "LICENSE must be MIT"; exit 1; }
[ -f companion/HELP.md ] || { echo "companion/HELP.md missing"; exit 1; }
if grep -rqi 'your-module-name' companion/ package.json; then echo "template placeholder left"; exit 1; fi
echo "manifest checks passed"
