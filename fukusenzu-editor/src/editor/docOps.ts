// 複線図データを変える操作（すべて新しい Doc を返す）。

import type { Box, Doc, Endpoint, Joint, Point, Rotation, Wire, WireColor, WireSize } from '../model/types.ts';
import { isJointEp, newId } from '../model/types.ts';
import { terminalPos } from '../model/devices.ts';
import { recommendSleeve } from '../model/sleeve.ts';
import type { Selection } from './editorTypes.ts';

export const GRID = 10;
export const snap = (v: number, g = GRID): number => Math.round(v / g) * g;
export const snapP = (p: Point, g = GRID): Point => ({ x: snap(p.x, g), y: snap(p.y, g) });

export function epPos(doc: Doc, ep: Endpoint): Point | undefined {
  if (isJointEp(ep)) {
    const j = doc.joints.find((x) => x.id === ep.joint);
    return j ? { x: j.x, y: j.y } : undefined;
  }
  const d = doc.devices.find((x) => x.id === ep.device);
  return d ? terminalPos(d, ep.terminal) : undefined;
}

export function insideBox(box: Box, p: Point): boolean {
  const dx = p.x - box.x;
  const dy = p.y - box.y;
  if (box.kind === 'joint') return dx * dx + dy * dy <= box.size * box.size;
  return Math.abs(dx) <= box.size && Math.abs(dy) <= box.size;
}

export function boxAt(doc: Doc, p: Point): Box | undefined {
  // 後ろに描いたもの（上にあるもの）を優先
  return [...doc.boxes].reverse().find((b) => insideBox(b, p));
}

const touches = (w: Wire, pred: (ep: Endpoint) => boolean) => pred(w.a) || pred(w.b);

export function deleteSelection(doc: Doc, sel: Selection): Doc {
  if (!sel) return doc;
  switch (sel.type) {
    case 'device':
      return {
        ...doc,
        devices: doc.devices.filter((d) => d.id !== sel.id),
        wires: doc.wires.filter((w) => !touches(w, (ep) => !isJointEp(ep) && ep.device === sel.id)),
        cables: doc.cables.filter((c) => c.a !== sel.id && c.b !== sel.id),
      };
    case 'box': {
      const jointIds = new Set(doc.joints.filter((j) => j.box === sel.id).map((j) => j.id));
      return {
        ...doc,
        boxes: doc.boxes.filter((b) => b.id !== sel.id),
        joints: doc.joints.filter((j) => !jointIds.has(j.id)),
        wires: doc.wires.filter((w) => !touches(w, (ep) => isJointEp(ep) && jointIds.has(ep.joint))),
        cables: doc.cables.filter((c) => c.a !== sel.id && c.b !== sel.id),
      };
    }
    case 'joint':
      return {
        ...doc,
        joints: doc.joints.filter((j) => j.id !== sel.id),
        wires: doc.wires.filter((w) => !touches(w, (ep) => isJointEp(ep) && ep.joint === sel.id)),
      };
    case 'wire':
      return { ...doc, wires: doc.wires.filter((w) => w.id !== sel.id) };
    case 'region':
      return { ...doc, regions: doc.regions.filter((r) => r.id !== sel.id) };
  }
}

export function rotateDevice(doc: Doc, id: string): Doc {
  return {
    ...doc,
    devices: doc.devices.map((d) => (d.id === id ? { ...d, rotation: (((d.rotation + 90) % 360) as Rotation) } : d)),
  };
}

export function addWire(doc: Doc, a: Endpoint, b: Endpoint, color: WireColor, size: WireSize, points: Point[]): { doc: Doc; id: string } {
  const id = newId('w');
  const wire: Wire = { id, a, b, color, size, points };
  return { doc: { ...doc, wires: [...doc.wires, wire] }, id };
}

export function addJoint(doc: Doc, p: Point, box: Box | undefined): { doc: Doc; joint: Joint } {
  const joint: Joint = { id: newId('j'), x: p.x, y: p.y, method: box?.method ?? 'sleeve' };
  if (box) joint.box = box.id;
  return { doc: { ...doc, joints: [...doc.joints, joint] }, joint };
}

export function updateItem<K extends 'devices' | 'boxes' | 'joints' | 'wires' | 'regions' | 'cables'>(
  doc: Doc,
  key: K,
  id: string,
  patch: Partial<Doc[K][number]>,
): Doc {
  const list = doc[key] as { id: string }[];
  return { ...doc, [key]: list.map((x) => (x.id === id ? { ...x, ...patch } : x)) };
}

export function wiresAtJoint(doc: Doc, jointId: string): Wire[] {
  return doc.wires.filter((w) => touches(w, (ep) => isJointEp(ep) && ep.joint === jointId));
}

export function recommendFor(doc: Doc, jointId: string) {
  return recommendSleeve(wiresAtJoint(doc, jointId).map((w) => w.size));
}

/** 電線を L 字に整える（横→縦、もう一度押すと縦→横） */
export function orthogonalize(doc: Doc, wireId: string): Doc {
  const w = doc.wires.find((x) => x.id === wireId);
  if (!w) return doc;
  const a = epPos(doc, w.a);
  const b = epPos(doc, w.b);
  if (!a || !b) return doc;
  const hv = { x: b.x, y: a.y };
  const vh = { x: a.x, y: b.y };
  const cur = w.points.length === 1 ? w.points[0] : undefined;
  const next = cur && cur.x === hv.x && cur.y === hv.y ? vh : hv;
  return updateItem(doc, 'wires', wireId, { points: a.x === b.x || a.y === b.y ? [] : [next] });
}

/** 内容が入る範囲 */
export function contentBounds(doc: Doc): { x: number; y: number; w: number; h: number } {
  const xs: number[] = [];
  const ys: number[] = [];
  const addP = (x: number, y: number, r = 0) => {
    xs.push(x - r, x + r);
    ys.push(y - r, y + r);
  };
  for (const d of doc.devices) addP(d.x, d.y, 50);
  for (const b of doc.boxes) addP(b.x, b.y, b.size + 20);
  for (const r of doc.regions) {
    addP(r.x, r.y);
    addP(r.x + r.w, r.y + r.h);
  }
  for (const w of doc.wires) for (const p of w.points) addP(p.x, p.y, 10);
  if (xs.length === 0) return { x: 0, y: 0, w: 1000, h: 700 };
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
