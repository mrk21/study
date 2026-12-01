#!/usr/bin/env bash
# 技能試験の本番の試験問題（q）と解答（a）の PDF をダウンロードして、ページごとの PNG にする。
#
# 使い方: fetch_problem.sh <試験日 YYYYMMDD> <番号 1〜13> <出力先ディレクトリ> [dpi]
# 例:     fetch_problem.sh 20260718 1 "$SCRATCHPAD/pdf-01"
#
# 出力: <出力先>/<試験日>_co_second_q01.pdf と _q01_p1.png〜p3.png、a01 も同じ。
# 令和 8 年度上期は 20260718（7/19 の PDF は同じファイル）。ほかの日付は
# 電工二種技能試験.md の「本番の問題用紙と解答」か、試験センターの一覧で確かめる。
set -euo pipefail

if [[ $# -lt 3 ]]; then
  sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'
  exit 1
fi

date=$1
num=$(printf '%02d' "$((10#$2))")
out=$3
dpi=${4:-150}

mkdir -p "$out"
cd "$out"

for kind in q a; do
  name="${date}_co_second_${kind}${num}"
  if [[ ! -s "$name.pdf" ]]; then
    curl -sSf -o "$name.pdf" "https://www.shiken.or.jp/construction/upload/$name.pdf"
  fi
  gs -q -dNOPAUSE -dBATCH -dSAFER -sDEVICE=png16m -r"$dpi" \
    -sOutputFile="${name}_p%d.png" "$name.pdf"
done

ls -1 "$PWD"
