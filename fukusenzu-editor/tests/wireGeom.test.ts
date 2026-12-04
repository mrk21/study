import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isHorizontal, joinLegs, moveSegment, outDir, routeOf, shapeOf, wireShape } from '../src/editor/wireGeom.ts';
import { normalizeDoc } from '../src/storage.ts';
import type { Doc, Point } from '../src/model/types.ts';
import { emptyDoc, lookPatch } from '../src/model/types.ts';

const R = { x: 1, y: 0 };
const L = { x: -1, y: 0 };
const D = { x: 0, y: 1 };
const pts = (legs: Point[][]) => joinLegs(legs).map((p) => `${p.x},${p.y}`);

test('直線は、端子と折れ点をそのまま結ぶ', () => {
  const s = shapeOf([{ x: 0, y: 0 }, { x: 50, y: 30 }, { x: 100, y: 0 }], 'straight', false, R);
  assert.equal(s.d, 'M 0 0 L 50 30 L 100 0');
  assert.equal(s.legs.length, 2);
});

test('直角：横に出る端子から右上へは、横に出てから縦（L 字）', () => {
  const s = shapeOf([{ x: 0, y: 0 }, { x: 100, y: -60 }], 'orthogonal', false, R);
  assert.deepEqual(pts(s.legs), ['0,0', '100,0', '100,-60']);
  // 下に出る端子（ランプなど）からなら、縦に出てから横
  const v = shapeOf([{ x: 0, y: 0 }, { x: 100, y: 60 }], 'orthogonal', false, D);
  assert.deepEqual(pts(v.legs), ['0,0', '0,60', '100,60']);
});

test('直角：横に出る端子どうしは、真ん中で折る（Z 字）', () => {
  const s = shapeOf([{ x: 0, y: 0 }, { x: 100, y: 60 }], 'orthogonal', false, R, L);
  assert.deepEqual(pts(s.legs), ['0,0', '50,0', '50,60', '100,60']);
});

test('直角：つなぐ先が端子の裏側なら、外へ少し出してから曲がる', () => {
  // 右に出る端子から、左上の接続点へ
  const s = shapeOf([{ x: 0, y: 0 }, { x: -80, y: -60 }], 'orthogonal', false, R);
  assert.deepEqual(pts(s.legs), ['0,0', '10,0', '10,-60', '-80,-60']);
});

test('直角：折れ点では必ず曲がり、折れ点を通る', () => {
  const s = shapeOf([{ x: 0, y: 0 }, { x: 60, y: 40 }, { x: 120, y: 100 }], 'orthogonal', false, R);
  // 横に出て折れ点の上で縦に曲がり、折れ点で横に曲がって、終わりの点の横で縦
  assert.deepEqual(pts(s.legs), ['0,0', '60,0', '60,40', '120,40', '120,100']);
});

test('直角：線分を縦横に動かす（draw.io と同じ）', () => {
  const R2 = { x: 1, y: 0 };
  // 横に出る端子どうしの Z 字：0,0 → 50,0 → 50,60 → 100,60。真ん中の縦の線分を x=80 へ
  const a = { x: 0, y: 0 };
  const b = { x: 100, y: 60 };
  const route = routeOf(shapeOf([a, b], 'orthogonal', false, R2, L));
  assert.deepEqual(route.map((p) => `${p.x},${p.y}`), ['0,0', '50,0', '50,60', '100,60']);
  assert.equal(isHorizontal(route, 1), false);
  const wp = moveSegment(route, 1, 80);
  assert.deepEqual(wp, [{ x: 80, y: 0 }, { x: 80, y: 60 }]);
  // 新しい折れ点で描き直すと、動かしたとおりの道筋になる
  assert.deepEqual(pts(shapeOf([a, ...wp, b], 'orthogonal', false, R2, L).legs), ['0,0', '80,0', '80,60', '100,60']);
  // 端子につながる線分（最初の横の線分）を下へ動かすと、端子の手前に段を作る
  const wp2 = moveSegment(route, 0, 20);
  assert.deepEqual(pts([[a, ...wp2, b]]), ['0,0', '10,0', '10,20', '50,20', '50,60', '100,60']);
  // 隣とそろう位置に動かすと、段は消える（折れ点が減る）
  assert.deepEqual(moveSegment(route, 1, 100), [{ x: 100, y: 0 }]);
});

test('角を丸くすると、角を Q（2 次ベジェ）でつなぐ', () => {
  const s = shapeOf([{ x: 0, y: 0 }, { x: 100, y: -60 }], 'orthogonal', true, R);
  assert.equal(s.d, 'M 0 0 L 92 0 Q 100 0 100 -8 L 100 -60');
});

test('曲線：直角の道筋の角を引き寄せる点にした曲線（draw.io と同じ）', () => {
  // 横に出る端子どうし：Z 字の道筋 0,0 → 50,0 → 50,60 → 100,60 を、S 字の曲線にする
  const s = shapeOf([{ x: 0, y: 0 }, { x: 100, y: 60 }], 'curved', false, R, L);
  assert.equal(s.d, 'M 0 0 Q 50 0 50 30 Q 50 60 100 60');
  // 折れ点を足す区間と ＋ は直角と同じ道筋で決める。線の上の点は端から端まで
  assert.deepEqual(pts(s.legs), ['0,0', '50,0', '50,60', '100,60']);
  assert.deepEqual(s.line[0], { x: 0, y: 0 });
  assert.deepEqual(s.line[s.line.length - 1], { x: 100, y: 60 });
  // 角がない（まっすぐ並ぶ）ときは直線
  assert.equal(shapeOf([{ x: 0, y: 0 }, { x: 100, y: 0 }], 'curved', false, R, L).d, 'M 0 0 L 100 0');
});

test('端子の向き：器具の中心から見た向き。回すと向きも回る', () => {
  const doc: Doc = emptyDoc();
  doc.devices = [
    { id: 's', kind: 'switch3', label: '', x: 100, y: 100, rotation: 0 },
    { id: 't', kind: 'switch3', label: '', x: 300, y: 100, rotation: 90 },
  ];
  assert.deepEqual(outDir(doc, { device: 's', terminal: '0' }), { x: 1, y: 0 });
  assert.deepEqual(outDir(doc, { device: 's', terminal: '3' }), { x: -1, y: 0 });
  const r = outDir(doc, { device: 't', terminal: '0' });
  assert.equal(r?.x, 0);
  assert.equal(Math.abs(r?.y ?? 0), 1);
  assert.equal(outDir(doc, { joint: 'j' }), undefined);
  // 電線の形は、端子の向きを使う
  doc.joints = [{ id: 'j', x: 200, y: 40, method: 'sleeve' }];
  doc.wires = [{ id: 'w', a: { device: 's', terminal: '0' }, b: { joint: 'j' }, color: 'black', size: '1.6', points: [], style: 'orthogonal' }];
  assert.deepEqual(pts(wireShape(doc, doc.wires[0])!.legs), ['126,100', '200,100', '200,40']);
});

test('線の形の保存：直線・角丸なしは書かない。知らない形は読み込むときに外す', () => {
  assert.deepEqual(lookPatch({ style: 'straight', rounded: false }), {});
  assert.deepEqual(lookPatch({ style: 'orthogonal', rounded: true }), { style: 'orthogonal', rounded: true });
  assert.deepEqual(lookPatch({ style: 'curved', rounded: true }), { style: 'curved' });
  const raw = JSON.parse(JSON.stringify(emptyDoc()));
  raw.devices = [{ id: 's', kind: 'switch', label: '', x: 0, y: 0, rotation: 0 }];
  raw.wires = [
    { id: 'a', a: { device: 's', terminal: 'a' }, b: { device: 's', terminal: 'b' }, color: 'black', size: '1.6', points: [], style: 'zigzag', rounded: 'yes' },
    { id: 'b', a: { device: 's', terminal: 'a' }, b: { device: 's', terminal: 'b' }, color: 'black', size: '1.6', points: [], style: 'curved' },
  ];
  const d = normalizeDoc(raw);
  assert.equal(d?.wires[0].style, undefined);
  assert.equal(d?.wires[0].rounded, undefined);
  assert.equal(d?.wires[1].style, 'curved');
});
