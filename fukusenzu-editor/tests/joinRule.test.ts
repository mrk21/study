import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDoc } from '../src/model/check.ts';
import { applyBoxRule, expectedMethod, ruleText } from '../src/model/joinRule.ts';
import { fromAiDoc, toAiDoc } from '../src/model/aiFormat.ts';
import { normalizeDoc } from '../src/storage.ts';
import type { Box, Doc, JoinMethod, Wire } from '../src/model/types.ts';
import { emptyDoc } from '../src/model/types.ts';

/** 接続方法の指摘がある接続点の id */
const methodIssues = (doc: Doc) =>
  checkDoc(doc)
    .issues.filter((i) => i.code === 'joint-method')
    .map((i) => i.targets[0])
    .sort();

/**
 * 電源 → ボックス A → スイッチ 2 個・ランプ 2 個（片切 2 回路）。
 * n：電源の白とランプ 2 個の白（3 本）、l：電源の黒とスイッチ 2 個（3 本）、r1・r2：スイッチとランプの帰り線（2 本）
 */
function twoLamps(box: Omit<Box, 'id' | 'kind' | 'label' | 'x' | 'y' | 'size'>, methods: Record<string, JoinMethod>, source: 'source' | 'breaker' = 'source'): Doc {
  const doc = emptyDoc();
  doc.devices = [
    source === 'source'
      ? { id: 'src', kind: 'source100', label: '', x: 0, y: 0, rotation: 0 }
      : { id: 'src', kind: 'breaker', label: '', x: 0, y: 0, rotation: 0, substitute: true },
    { id: 'la', kind: 'receptacle', label: 'イ', x: 0, y: 0, rotation: 0 },
    { id: 'lb', kind: 'receptacle', label: 'ロ', x: 0, y: 0, rotation: 0 },
    { id: 'sa', kind: 'switch', label: 'イ', x: 0, y: 0, rotation: 0 },
    { id: 'sb', kind: 'switch', label: 'ロ', x: 0, y: 0, rotation: 0 },
  ];
  doc.boxes = [{ id: 'A', kind: 'joint', label: 'A', x: 0, y: 0, size: 60, ...box }];
  doc.joints = ['n', 'l', 'r1', 'r2'].map((id) => ({ id, box: 'A', x: 0, y: 0, method: methods[id] ?? 'sleeve' }));
  let i = 0;
  const w = (a: Wire['a'], b: Wire['b'], color: Wire['color']): Wire => ({ id: `w${i++}`, a, b, color, size: '1.6', points: [] });
  doc.wires = [
    w({ device: 'src', terminal: 'N' }, { joint: 'n' }, 'white'),
    w({ device: 'src', terminal: 'L' }, { joint: 'l' }, 'black'),
    w({ device: 'la', terminal: 'W' }, { joint: 'n' }, 'white'),
    w({ device: 'lb', terminal: 'W' }, { joint: 'n' }, 'white'),
    w({ device: 'sa', terminal: 'a' }, { joint: 'l' }, 'black'),
    w({ device: 'sb', terminal: 'a' }, { joint: 'l' }, 'black'),
    w({ device: 'sa', terminal: 'b' }, { joint: 'r1' }, 'any'),
    w({ device: 'la', terminal: 'L' }, { joint: 'r1' }, 'black'),
    w({ device: 'sb', terminal: 'b' }, { joint: 'r2' }, 'any'),
    w({ device: 'lb', terminal: 'L' }, { joint: 'r2' }, 'black'),
  ];
  return doc;
}

test('本数で分ける（3 本の接続箇所は差込形コネクタ、その他はリングスリーブ：R8 No.10 の形）', () => {
  const box = { method: 'sleeve' as const, mixed: { by: 'count' as const, count: 3 } };
  assert.equal(ruleText(box), '3 本の接続箇所は差込形コネクタ、その他はリングスリーブ');
  // 条件のとおり：3 本の n・l はコネクタ、2 本の r1・r2 はスリーブ
  const ok = twoLamps(box, { n: 'connector', l: 'connector' });
  assert.deepEqual(methodIssues(ok), []);
  assert.equal(checkDoc(ok).issues.filter((i) => i.level === 'error').length, 0);
  // 3 本の l をスリーブ、2 本の r1 をコネクタにすると、両方見つかる
  const bad = twoLamps(box, { n: 'connector', r1: 'connector' });
  assert.deepEqual(methodIssues(bad), ['l', 'r1']);
  const msg = checkDoc(bad).issues.find((i) => i.code === 'joint-method' && i.targets[0] === 'l')?.message ?? '';
  assert.match(msg, /この接続点（3 本）は差込形コネクタです/);
});

test('電源からの電線で分ける（電源側電線との接続箇所はリングスリーブ、その他は差込形コネクタ：R8 No.11 の形）', () => {
  const box = { method: 'connector' as const, mixed: { by: 'source' as const } };
  const ok = twoLamps(box, { n: 'sleeve', l: 'sleeve', r1: 'connector', r2: 'connector' });
  assert.deepEqual(methodIssues(ok), []);
  const bad = twoLamps(box, { n: 'sleeve', l: 'connector', r1: 'sleeve', r2: 'connector' });
  assert.deepEqual(methodIssues(bad), ['l', 'r1']);
  // 端子台で代用した遮断器からの電線も、電源からの電線として扱う
  const viaBreaker = twoLamps(box, { n: 'sleeve', l: 'sleeve', r1: 'connector', r2: 'connector' }, 'breaker');
  assert.deepEqual(methodIssues(viaBreaker), []);
  assert.equal(expectedMethod(viaBreaker, viaBreaker.boxes[0], 'n'), 'sleeve');
});

test('すべて同じ・接続点ごとに選ぶ', () => {
  assert.deepEqual(methodIssues(twoLamps({ method: 'sleeve' }, { r2: 'connector' })), ['r2']);
  assert.deepEqual(methodIssues(twoLamps({ method: 'sleeve', mixed: { by: 'free' } }, { r2: 'connector', n: 'connector' })), []);
});

test('条件のとおりにする（applyBoxRule）', () => {
  const doc = applyBoxRule(twoLamps({ method: 'sleeve', mixed: { by: 'count', count: 3 } }, {}), 'A');
  assert.deepEqual(
    doc.joints.map((j) => `${j.id}:${j.method}`),
    ['n:connector', 'l:connector', 'r1:sleeve', 'r2:sleeve'],
  );
  // 接続点ごとに選ぶときは変えない
  const free = twoLamps({ method: 'sleeve', mixed: { by: 'free' } }, { r1: 'connector' });
  assert.deepEqual(applyBoxRule(free, 'A').joints, free.joints);
});

test('分ける条件と接続点の接続材が、AI 用の JSON を通っても残る。接続材がない接続点は条件で決める', () => {
  const doc = twoLamps({ method: 'connector', mixed: { by: 'source' } }, { n: 'sleeve', l: 'sleeve', r1: 'connector', r2: 'connector' });
  const { ai } = toAiDoc(doc);
  assert.equal(ai.boxes[0].mixed, 'source');
  const back = fromAiDoc(ai).doc;
  assert.deepEqual(back.boxes[0].mixed, { by: 'source' });
  assert.deepEqual(
    back.joints.map((j) => j.method),
    ['sleeve', 'sleeve', 'connector', 'connector'],
  );
  // 接続材を省くと、ボックスの条件（3 本はコネクタ）で決まる
  const ai2 = toAiDoc(twoLamps({ method: 'sleeve', mixed: { by: 'count', count: 3 } }, {})).ai;
  ai2.boxes[0].mixed = 'count';
  ai2.boxes[0].mixedCount = 3;
  for (const j of ai2.joints) delete j.method;
  const back2 = fromAiDoc(ai2).doc;
  assert.deepEqual(
    back2.joints.map((j) => j.method),
    ['connector', 'connector', 'sleeve', 'sleeve'],
  );
  // コネクタの接続点にはスリーブの指定を残さない
  assert.ok(back2.joints.filter((j) => j.method === 'connector').every((j) => !j.sleeve && !j.mark));
  assert.ok(back2.joints.filter((j) => j.method === 'sleeve').every((j) => j.sleeve && j.mark));
});

test('読み込むとき、おかしな分ける条件は外す', () => {
  const doc = twoLamps({ method: 'sleeve' }, {});
  const raw = JSON.parse(JSON.stringify(doc));
  raw.boxes = [
    { ...raw.boxes[0], id: 'A', mixed: { by: 'count', count: 99 } },
    { ...raw.boxes[0], id: 'B', mixed: { by: 'count', count: 4 } },
    { ...raw.boxes[0], id: 'C', mixed: { by: 'nope' } },
  ];
  const d = normalizeDoc(raw);
  assert.deepEqual(
    d?.boxes.map((b) => b.mixed),
    [undefined, { by: 'count', count: 4 }, undefined],
  );
});
