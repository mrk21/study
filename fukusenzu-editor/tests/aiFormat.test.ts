import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromAiDoc, toAiDoc } from '../src/model/aiFormat.ts';
import { checkDoc } from '../src/model/check.ts';
import { sampleNo1 } from '../src/model/sample.ts';

test('AI 用の JSON に変換して戻しても、回路は同じ', () => {
  const doc = sampleNo1();
  const { ai, ids } = toAiDoc(doc);
  assert.equal(ai.wires[0].from, `${ids.toShort.get('src')}.N`);
  const { doc: back, warnings } = fromAiDoc(ai);
  assert.deepEqual(warnings, []);
  assert.equal(back.wires.length, doc.wires.length);
  assert.equal(back.cables.length, doc.cables.length);
  const before = checkDoc(doc);
  const after = checkDoc(back);
  assert.deepEqual(after.issues.filter((i) => i.level === 'error'), []);
  assert.deepEqual(
    after.rows.map((r) => Object.values(r.values)),
    before.rows.map((r) => Object.values(r.values)),
  );
});

test('おかしな電線は読み飛ばして warnings に入れる', () => {
  const { ai } = toAiDoc(sampleNo1());
  ai.wires.push({ from: 'd99.W', to: 'j1', color: 'white', size: '1.6' });
  ai.devices.push({ id: 'dx', kind: 'nope' as never, label: '', x: 0, y: 0 });
  const { doc, warnings } = fromAiDoc(ai);
  assert.equal(warnings.length, 2);
  assert.equal(doc.wires.length, 17);
});
