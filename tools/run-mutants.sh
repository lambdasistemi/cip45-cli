#!/usr/bin/env bash
set -euo pipefail

if [ -z "${RUN_MUTANTS_IN_SHELL:-}" ]; then
  export RUN_MUTANTS_IN_SHELL=1
  exec nix shell nixpkgs#elan nixpkgs#jq nixpkgs#gawk nixpkgs#gnused nixpkgs#gnugrep \
    nixpkgs#diffutils nixpkgs#findutils nixpkgs#coreutils nixpkgs#bash -c bash "$0" "$@"
fi

usage() {
  echo "usage: $0 [--write] [--only ID]..." >&2
  echo "  checks every row of lean/LINK-MUTANTS.md: the edit applies to one place of" >&2
  echo "  lean/Link/Machine.lean, the counterexample builds against the edited machine" >&2
  echo "  with no sorryAx, it fails against the unedited machine, and the result column" >&2
  echo "  matches; --write fills the result column instead of checking it" >&2
  exit 2
}

repo=$(cd "$(dirname "$0")/.." && pwd)
lean_dir=$repo/lean
mutants=$lean_dir/mutants
ledger=$lean_dir/LINK-MUTANTS.md
machine=$lean_dir/Link/Machine.lean
statements=$lean_dir/Link/Statements.lean
edits=$mutants/edits.json

write=false
only=()
while [ $# -gt 0 ]; do
  case $1 in
    --write) write=true ;;
    --only) shift; only+=("$1") ;;
    *) usage ;;
  esac
  shift
done

for tool in lean jq awk sed grep diff cmp xargs mktemp nproc tr; do
  command -v "$tool" >/dev/null || { echo "missing $tool on PATH" >&2; exit 2; }
done

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/rows" "$work/results"

awk '
  BEGIN { mode = 0 }
  mode == 2 {
    if ($0 ~ /^[^ \t]/) mode = 0
    else next
  }
  mode == 0 && $0 ~ /^(@\[[^]]*\] )?(private |protected )?theorem / { mode = 1 }
  mode == 1 && $0 ~ /:=([ \t]+by)?[ \t]*$/ {
    sub(/:=([ \t]+by)?[ \t]*$/, ":= sorry")
    print
    mode = 2
    next
  }
  $0 !~ /^import / { print }
' "$statements" > "$work/statements.lean"

if [ ${#only[@]} -gt 0 ]; then
  ids=("${only[@]}")
else
  mapfile -t ids < <(jq -r '.[].id' "$edits")
fi

status=0
for file in "$mutants"/rows/*.lean; do
  id=$(basename "$file" .lean)
  jq -e --arg id "$id" 'any(.[]; .id == $id)' "$edits" >/dev/null \
    || { echo "$id: counterexample file without a row in edits.json" >&2; status=1; }
done

check_row() {
  local id=$1 work=$2
  local out=$work/results/$id
  local row
  row=$(jq -c --arg id "$id" '.[] | select(.id == $id)' "$edits")
  if [ -z "$row" ]; then echo "no such row" > "$out.fail"; return; fi
  local theorem
  theorem=$(jq -r '.theorem' <<<"$row")
  local proof=$mutants/rows/$id.lean
  if [ ! -f "$proof" ]; then echo "no counterexample file rows/$id.lean" > "$out.fail"; return; fi
  if ! jq -j -n --rawfile src "$machine" --argjson row "$row" '
      ($src | split("\n")) as $lines
      | ($row.line - 1) as $i
      | ($row.before | split("\n") | length) as $k
      | ($lines[$i:$i + $k] | join("\n")) as $region
      | ($region | split($row.before)) as $parts
      | if $row.before == $row.after then error("the edit changes nothing")
        elif ($parts | length) != 2 then
          error("the text before the edit occurs \(($parts | length) - 1) times at line \($row.line)")
        else ($lines[:$i] + [$parts | join($row.after)] + $lines[$i + $k:]) | join("\n")
        end
    ' > "$work/rows/$id.machine" 2> "$out.edit"; then
    { echo "edit does not apply:"; cat "$out.edit"; } > "$out.fail"; return
  fi
  if cmp -s "$work/rows/$id.machine" "$machine"; then
    echo "the edited machine equals the unedited one" > "$out.fail"; return
  fi
  local tail
  tail=$(printf '\ntheorem rowCheck : ¬ type_of%% @Link.%s := refutation\n\nend Link\n\n#print axioms Link.rowCheck\n' "$theorem")
  for variant in mutant subject; do
    local source=$work/rows/$id.machine
    [ "$variant" = subject ] && source=$machine
    {
      cat "$source"
      cat "$work/statements.lean"
      cat "$mutants/Kit.lean"
      printf '\nnamespace Link\n\nopen Witness\n\n'
      cat "$proof"
      printf '%s\n' "$tail"
    } > "$work/rows/$id.$variant.lean"
  done
  if ! (cd "$lean_dir" && lean "$work/rows/$id.mutant.lean") > "$out.mutant" 2>&1; then
    { echo "counterexample does not build against the edited machine:"
      grep -v 'declaration uses .sorry.' "$out.mutant" | head -40; } > "$out.fail"; return
  fi
  local axioms
  axioms=$(grep -E "'Link.rowCheck' (depends on axioms|does not depend)" "$out.mutant" || true)
  if [ -z "$axioms" ]; then
    { echo "no axiom report for the counterexample:"; cat "$out.mutant"; } > "$out.fail"; return
  fi
  local extra
  extra=$(sed -n "s/.*depends on axioms: \[\(.*\)\]/\1/p" <<<"$axioms" | tr ',' '\n' | tr -d ' ' \
    | grep -vxE 'propext|Classical\.choice|Quot\.sound' || true)
  if [ -n "$extra" ]; then
    echo "counterexample depends on axioms beyond the standard ones: $extra" > "$out.fail"; return
  fi
  if (cd "$lean_dir" && lean "$work/rows/$id.subject.lean") > "$out.subject" 2>&1; then
    echo "counterexample also builds against the unedited machine" > "$out.fail"; return
  fi
  echo "refuted" > "$out.ok"
}
export -f check_row
export edits machine mutants lean_dir

printf '%s\n' "${ids[@]}" | xargs -P "${MUTANT_JOBS:-$(nproc)}" -I{} bash -c 'check_row "$1" "$2"' _ {} "$work"

declare -A result
for id in "${ids[@]}"; do
  if [ -f "$work/results/$id.ok" ]; then
    result[$id]=$(cat "$work/results/$id.ok")
    echo "$id: ${result[$id]}"
  else
    result[$id]=""
    echo "$id: FAILED"
    sed 's/^/    /' "$work/results/$id.fail"
    status=1
  fi
done

if [ ${#only[@]} -gt 0 ]; then
  exit $status
fi

results_json=$(for id in "${ids[@]}"; do jq -n --arg id "$id" --arg r "${result[$id]}" '{($id): $r}'; done | jq -s 'add')

jq -r --argjson results "$results_json" '
  def cell: gsub("\\|"; "\\|");
  def code: gsub("\n *"; " ⏎ ") | "`" + . + "`";
  "| Id | Line | Edit (before → after) | Rule it breaks | Theorem that guards it | Result |",
  "|---|---|---|---|---|---|",
  (.[] |
    (.before | split("\n") | length) as $k
    | (if $k > 1 then "\(.line)–\(.line + $k - 1)" else "\(.line)" end) as $line
    | (if .after == "" then "drop " + (.before | code) else (.before | code) + " → " + (.after | code) end) as $edit
    | "| \(.id) | \($line) | \($edit | cell) | \(.rule | cell) | \(.theorem) | \($results[.id] // "") |")
' "$edits" > "$work/table.md"

awk -v table="$work/table.md" '
  /^\| Id \|/ && !done { while ((getline line < table) > 0) print line; skipping = 1; done = 1; next }
  skipping && /^\|/ { next }
  { skipping = 0; print }
' "$ledger" > "$work/ledger.md"

if $write; then
  cp "$work/ledger.md" "$ledger"
  echo "wrote the result column of $ledger"
elif ! diff -u "$ledger" "$work/ledger.md"; then
  echo "the ledger's table disagrees with the edits and this run; rerun with --write" >&2
  status=1
fi

exit $status
