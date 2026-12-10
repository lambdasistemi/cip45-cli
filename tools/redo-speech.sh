#!/usr/bin/env bash
# Regenerate the read-aloud companions of every page and of the README.
set -euo pipefail
cd "$(dirname "$0")/.."
exec nix develop --impure --expr 'import ./nix/docs-shell.nix' --quiet -c bash -euo pipefail -c '
  mkdocs-speech docs
  scratch=$(mktemp -d)
  cp README.md "$scratch/"
  mkdocs-speech "$scratch"
  python3 - "$scratch/README.speech.json" README.md <<PY
import hashlib, json, sys
data = json.load(open(sys.argv[1]))
data["_source"] = {"file": "README.md", "sha256": hashlib.sha256(open(sys.argv[2], "rb").read()).hexdigest()}
json.dump(data, open("README.speech.json", "w"), indent=2, ensure_ascii=False)
open("README.speech.json", "a").write("\n")
PY
  rm -rf "$scratch"
'
