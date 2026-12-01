import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDoc } from '../src/model/check.ts';
import { sampleNo1 } from '../src/model/sample.ts';
import { recommendSleeve } from '../src/model/sleeve.ts';
import type { Doc, Wire } from '../src/model/types.ts';
import { emptyDoc } from '../src/model/types.ts';

const errors = (doc: Doc) => checkDoc(doc).issues.filter((i) => i.level === 'error');
const codes = (doc: Doc) => errors(doc).map((i) => i.code);

test('サンプル（R8 No.1 の公式解答）はエラーなし', () => {
  const report = checkDoc(sampleNo1());
  assert.deepEqual(
    report.issues.filter((i) => i.level !== 'info'),
    [],
  );
  assert.equal(report.rows.length, 8);
  // Hイ だけ入：イ だけ点灯、Hイ の表示灯は消灯
  const row = report.rows.find((r) => r.states.join(',') === '入,切,切');
  assert.ok(row);
  assert.equal(row.values.ci, true);
  assert.equal(row.values.rro, false);
  assert.equal(row.values.lha, false);
  assert.equal(row.values['swi#ind'], false);
  const allOff = report.rows.find((r) => r.states.join(',') === '切,切,切');
  assert.equal(allOff?.values['swi#ind'], true);
});

test('電源の黒とロの帰り線を取り違えると見つかる（ノートの「Hイだけ入」の確かめ方）', () => {
  const doc = sampleNo1();
  // jA2（電源の黒）と jA4（3C の黒＝ロの帰り線）に入るスイッチ側の線を入れ替える
  const w8 = doc.wires.find((w) => w.id === 'w8') as Wire;
  const w10 = doc.wires.find((w) => w.id === 'w10') as Wire;
  w8.b = { device: 'swro', terminal: 'b' };
  w10.a = { device: 'swi', terminal: 'a' };
  const c = codes(doc);
  assert.ok(c.includes('not-controlled') || c.includes('wrong-controller') || c.includes('never-lit'), c.join(','));
});

test('受金ねじ部に黒をつなぐと極性のエラー', () => {
  const doc = sampleNo1();
  const w14 = doc.wires.find((w) => w.id === 'w14') as Wire;
  const w15 = doc.wires.find((w) => w.id === 'w15') as Wire;
  w14.a = { device: 'rro', terminal: 'L' };
  w15.a = { device: 'rro', terminal: 'W' };
  const c = codes(doc);
  assert.ok(c.includes('polarity'), c.join(','));
});

test('接地側と非接地側をつなぐと短絡', () => {
  const doc = sampleNo1();
  doc.wires.push({ id: 'x', a: { joint: 'jA1' }, b: { joint: 'jA2' }, color: 'white', size: '1.6', points: [] });
  assert.ok(codes(doc).includes('short'));
});

test('スリーブの刻印を間違えるとエラー', () => {
  const doc = sampleNo1();
  const j = doc.joints.find((x) => x.id === 'jA2');
  if (j) j.mark = '○';
  assert.ok(codes(doc).includes('sleeve-wrong'));
});

test('ケーブルの心線数が合わないとエラー', () => {
  const doc = sampleNo1();
  doc.wires = doc.wires.filter((w) => w.id !== 'w7');
  assert.ok(codes(doc).includes('cable-count'));
});

function threeWay(withFourWay: boolean): Doc {
  const doc = emptyDoc();
  doc.devices = [
    { id: 'src', kind: 'source100', label: '', x: 0, y: 0, rotation: 0 },
    { id: 'lamp', kind: 'receptacle', label: 'イ', x: 0, y: 0, rotation: 0 },
    { id: 's1', kind: 'switch3', label: 'イ', x: 0, y: 0, rotation: 0 },
    { id: 's2', kind: 'switch3', label: 'イ', x: 0, y: 0, rotation: 0 },
  ];
  doc.boxes = [{ id: 'A', kind: 'joint', label: 'A', x: 0, y: 0, size: 60, method: 'connector' }];
  doc.joints = [
    { id: 'n', box: 'A', x: 0, y: 0, method: 'connector' },
    { id: 'l', box: 'A', x: 0, y: 0, method: 'connector' },
    { id: 'r', box: 'A', x: 0, y: 0, method: 'connector' },
  ];
  let i = 0;
  const w = (a: Wire['a'], b: Wire['b'], color: Wire['color']): Wire => ({ id: `w${i++}`, a, b, color, size: '1.6', points: [] });
  doc.wires = [
    w({ device: 'src', terminal: 'N' }, { joint: 'n' }, 'white'),
    w({ device: 'src', terminal: 'L' }, { joint: 'l' }, 'black'),
    w({ device: 'lamp', terminal: 'W' }, { joint: 'n' }, 'white'),
    w({ device: 'lamp', terminal: 'L' }, { joint: 'r' }, 'black'),
    w({ device: 's1', terminal: '0' }, { joint: 'l' }, 'black'),
    w({ device: 's2', terminal: '0' }, { joint: 'r' }, 'any'),
  ];
  if (withFourWay) {
    doc.devices.push({ id: 's4', kind: 'switch4', label: 'イ', x: 0, y: 0, rotation: 0 });
    doc.wires.push(
      w({ device: 's1', terminal: '1' }, { device: 's4', terminal: '1' }, 'any'),
      w({ device: 's1', terminal: '3' }, { device: 's4', terminal: '3' }, 'any'),
      w({ device: 's4', terminal: '2' }, { device: 's2', terminal: '1' }, 'any'),
      w({ device: 's4', terminal: '4' }, { device: 's2', terminal: '3' }, 'any'),
    );
  } else {
    doc.wires.push(
      w({ device: 's1', terminal: '1' }, { device: 's2', terminal: '1' }, 'any'),
      w({ device: 's1', terminal: '3' }, { device: 's2', terminal: '3' }, 'any'),
    );
  }
  return doc;
}

test('3路スイッチ 2 個：どちらでも点滅できる', () => {
  assert.deepEqual(codes(threeWay(false)), []);
});

test('3路 2 個＋4路 1 個：どれでも点滅できる', () => {
  assert.deepEqual(codes(threeWay(true)), []);
});

test('3路の 1 と 3 を取り違えると、点滅できない状態がある', () => {
  const doc = threeWay(true);
  const bad = doc.wires.find((x) => 'device' in x.a && x.a.device === 's4' && x.a.terminal === '2') as Wire;
  bad.a = { device: 's4', terminal: '3' };
  const w2 = doc.wires.find((x) => 'device' in x.a && x.a.device === 's1' && x.a.terminal === '3') as Wire;
  w2.b = { device: 's4', terminal: '2' };
  assert.ok(codes(doc).length > 0);
});

test('パイロットランプ：異時点滅（スイッチと並列）', () => {
  const doc = emptyDoc();
  doc.devices = [
    { id: 'src', kind: 'source100', label: '', x: 0, y: 0, rotation: 0 },
    { id: 'lamp', kind: 'receptacle', label: 'イ', x: 0, y: 0, rotation: 0 },
    { id: 's', kind: 'switch', label: 'イ', x: 0, y: 0, rotation: 0 },
    { id: 'pl', kind: 'pilot', label: 'イ', x: 0, y: 0, rotation: 0, plMode: 'opposite' },
  ];
  doc.wires = [
    { id: '1', a: { device: 'src', terminal: 'N' }, b: { device: 'lamp', terminal: 'W' }, color: 'white', size: '1.6', points: [] },
    { id: '2', a: { device: 'src', terminal: 'L' }, b: { device: 's', terminal: 'a' }, color: 'black', size: '1.6', points: [] },
    { id: '3', a: { device: 's', terminal: 'b' }, b: { device: 'lamp', terminal: 'L' }, color: 'any', size: '1.6', points: [] },
    { id: '4', a: { device: 'pl', terminal: 'a' }, b: { device: 's', terminal: 'a' }, color: 'black', size: '1.6', points: [] },
    { id: '5', a: { device: 'pl', terminal: 'b' }, b: { device: 's', terminal: 'b' }, color: 'any', size: '1.6', points: [] },
  ];
  const report = checkDoc(doc);
  assert.deepEqual(report.issues.filter((i) => i.level === 'error').map((i) => i.code), []);
  const off = report.rows.find((r) => r.states[0] === '切');
  assert.equal(off?.values.pl, true);
  assert.equal(off?.values.lamp, false);
  doc.devices[3].plMode = 'same';
  assert.ok(codes(doc).includes('pilot-mode'));
});

test('リングスリーブの選び方（ノートの表）', () => {
  assert.deepEqual(recommendSleeve(['1.6', '1.6']), { sleeve: '小', mark: '○' });
  assert.deepEqual(recommendSleeve(['1.6', '1.6', '1.6', '1.6']), { sleeve: '小', mark: '小' });
  assert.deepEqual(recommendSleeve(['2.0', '1.6', '1.6']), { sleeve: '小', mark: '小' });
  assert.deepEqual(recommendSleeve(['2.0', '2.0']), { sleeve: '小', mark: '小' });
  assert.deepEqual(recommendSleeve(['2.0', '2.0', '1.6']), { sleeve: '中', mark: '中' });
  assert.deepEqual(recommendSleeve(['1.6', '1.6', '1.6', '1.6', '1.6']), { sleeve: '中', mark: '中' });
  assert.deepEqual(recommendSleeve(['2.0', '2.0', '2.0', '2.0']), { sleeve: '中', mark: '中' });
  assert.deepEqual(recommendSleeve(Array(7).fill('1.6')), { sleeve: '大', mark: '大' });
  assert.deepEqual(recommendSleeve(['2.0', ...Array(6).fill('1.6')]), { sleeve: '大', mark: '大' });
});
