#!/usr/bin/env bash
# 採点に使った写真を、記録と同名のディレクトリに置く。
# 向きを直し（-auto-orient）、撮影情報を消し（-strip）、長い辺を 2400 px 以下に縮める。
# 切り抜きはしない。同じ名前のファイルがあれば上書きせずに止まる。
#
# 使い方: save_photos.sh <出力先ディレクトリ> <元画像>=<名前> ...
# 例:     save_photos.sh 電工二種技能試験/2026-11-30_R8-No01 \
#           "$IMAGES/1.jpg=front" "$IMAGES/2.jpg=back"
set -euo pipefail

if [[ $# -lt 2 ]]; then
  sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'
  exit 1
fi

dest=$1
shift
mkdir -p "$dest"

for pair in "$@"; do
  src=${pair%%=*}
  name=${pair#*=}
  name=${name%.jpg}
  if [[ "$src" == "$pair" || -z "$name" ]]; then
    echo "形式は <元画像>=<名前>: $pair" >&2
    exit 1
  fi
  out="$dest/$name.jpg"
  if [[ -e "$out" ]]; then
    echo "既にある: $out" >&2
    exit 1
  fi
  convert "$src" -auto-orient -strip -resize '2400x2400>' -quality 85 "$out"
done

identify "$dest"/*.jpg | awk '{print $1, $3}'
du -h "$dest"/*.jpg
