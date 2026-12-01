// リングスリーブと刻印の選び方。
// 出典：../電気回路.md の「リングスリーブの使い方」（Panasonic 用語集 圧着マーク、japan-ems の足し算の方法）。
// 足し算の方法（1.6 mm＝2、2.0 mm＝3.5、2.6 mm＝5.5。8 以下は小、14 以下は中、それより上は大。
// 1.6 mm × 7 本だけは 14 でも大）は、ノートの表の組み合わせをすべて再現する。
// 2.6 mm × 2 本が中になる点だけは、ノートでもメーカーの資料で確認できていない。

import type { SleeveMark, SleeveSize, WireSize } from './types.ts';

const WEIGHT: Record<WireSize, number> = { '1.6': 2, '2.0': 3.5, '2.6': 5.5 };

export interface SleeveChoice {
  sleeve: SleeveSize;
  mark: SleeveMark;
}

export function recommendSleeve(sizes: WireSize[]): SleeveChoice | null {
  if (sizes.length < 2) return null;
  const n16 = sizes.filter((s) => s === '1.6').length;
  if (n16 === 2 && sizes.length === 2) return { sleeve: '小', mark: '○' };
  if (n16 === 7 && sizes.length === 7) return { sleeve: '大', mark: '大' };
  const sum = sizes.reduce((acc, s) => acc + WEIGHT[s], 0);
  const sleeve: SleeveSize = sum <= 8 ? '小' : sum <= 14 ? '中' : '大';
  return { sleeve, mark: sleeve };
}

export function describeSizes(sizes: WireSize[]): string {
  const counts = new Map<WireSize, number>();
  for (const s of sizes) counts.set(s, (counts.get(s) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .map(([s, n]) => `${s}mm×${n}`)
    .join(' + ');
}
