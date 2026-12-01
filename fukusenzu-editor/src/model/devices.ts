// 器具の一覧：端子の位置、回路チェック用の動作、AI に渡す説明。
// 端子の割り当ては、令和 8 年度上期の公式解答（No.1、3、4、5、8、13 の複線図）と
// 試験に出た接点の図（四路は R8 上 問 50）で確かめたもの。

import type { Device, DeviceKind, Point, Rotation } from './types.ts';

export interface TerminalDef {
  id: string;
  x: number;
  y: number;
  /** W：接地側（白をつなぐ端子）、E：接地極（緑） */
  pol?: 'W' | 'E';
  /** 白の指定はないが、接地側につなぐ必要がある端子（確認表示灯内蔵スイッチの 3） */
  needsN?: boolean;
}

export type SwitchState = { name: string; closed: [string, string][] };

export type SimSpec =
  | { type: 'source'; potentials: Record<string, number> }
  | { type: 'lamp'; a: string; b: string }
  | { type: 'pilot'; a: string; b: string }
  | { type: 'outlet'; a: string; b: string }
  | {
      type: 'switch';
      states: SwitchState[];
      /** 内蔵の表示灯 */
      indicator?: { a: string; b: string; litWhen: 'off' | 'on' };
      /** 動作に電源が必要な器具（タイムスイッチ、自動点滅器）：この 2 端子の間に電圧が必要 */
      supply?: [string, string];
    }
  | { type: 'none' };

export type Category = '電源' | 'ランプ類' | 'スイッチ' | 'コンセント' | '端子台' | 'その他';

export interface DeviceDef {
  kind: DeviceKind;
  name: string;
  /** 画面とログで使う短い名前 */
  short: string;
  category: Category;
  w: number;
  h: number;
  terminals: TerminalDef[];
  sim: SimSpec;
  /** AI に渡す説明（端子の意味） */
  desc: string;
}

const ONOFF = (a: string, b: string): SwitchState[] => [
  { name: '切', closed: [] },
  { name: '入', closed: [[a, b]] },
];

const lampTerms = (y = 24): TerminalDef[] => [
  { id: 'W', x: -10, y, pol: 'W' },
  { id: 'L', x: 10, y },
];

export const DEVICE_DEFS: Record<DeviceKind, DeviceDef> = {
  source100: {
    kind: 'source100',
    name: '電源 1φ2W 100V',
    short: '電源100V',
    category: '電源',
    w: 80,
    h: 60,
    terminals: [
      { id: 'N', x: 40, y: -10 },
      { id: 'L', x: 40, y: 10 },
    ],
    sim: { type: 'source', potentials: { L: 1, N: 0 } },
    desc: '端子 N＝接地側（白）、L＝非接地側（黒）',
  },
  source200: {
    kind: 'source200',
    name: '電源 1φ 200V',
    short: '電源200V',
    category: '電源',
    w: 80,
    h: 60,
    terminals: [
      { id: 'L1', x: 40, y: -10 },
      { id: 'L2', x: 40, y: 10 },
    ],
    sim: { type: 'source', potentials: { L1: 1, L2: -1 } },
    desc: '単相 200V（対地電圧 150V 以下）。端子 L1、L2 はどちらも非接地側。接地線は別に接地極（ground）を置く',
  },
  source3p: {
    kind: 'source3p',
    name: '電源 3φ3W 200V',
    short: '電源3φ',
    category: '電源',
    w: 80,
    h: 70,
    terminals: [
      { id: 'R', x: 40, y: -20 },
      { id: 'S', x: 40, y: 0 },
      { id: 'T', x: 40, y: 20 },
    ],
    sim: { type: 'source', potentials: { R: 1, S: 0, T: -1 } },
    desc: '三相 200V。端子 R＝赤、S＝白（接地側）、T＝黒（公式解答の例）',
  },
  receptacle: {
    kind: 'receptacle',
    name: 'ランプレセプタクル',
    short: 'R',
    category: 'ランプ類',
    w: 40,
    h: 40,
    terminals: lampTerms(),
    sim: { type: 'lamp', a: 'L', b: 'W' },
    desc: '端子 W＝受金ねじ部（接地側、白）、L＝中心接点側',
  },
  ceilingSq: {
    kind: 'ceilingSq',
    name: '引掛シーリング（角）',
    short: 'CL角',
    category: 'ランプ類',
    w: 48,
    h: 28,
    terminals: lampTerms(22),
    sim: { type: 'lamp', a: 'L', b: 'W' },
    desc: '端子 W＝接地側（白、「接地側」と表示）、L＝もう一方',
  },
  ceilingRd: {
    kind: 'ceilingRd',
    name: '引掛シーリング（丸）',
    short: 'CL丸',
    category: 'ランプ類',
    w: 40,
    h: 40,
    terminals: lampTerms(),
    sim: { type: 'lamp', a: 'L', b: 'W' },
    desc: '端子 W＝接地側（白）、L＝もう一方',
  },
  light: {
    kind: 'light',
    name: '照明器具（蛍光灯・施工省略など）',
    short: '照明',
    category: 'ランプ類',
    w: 70,
    h: 28,
    terminals: lampTerms(22),
    sim: { type: 'lamp', a: 'L', b: 'W' },
    desc: '施工省略の蛍光灯、換気扇などのランプ類。端子 W＝接地側（白）、L＝もう一方',
  },
  pilot: {
    kind: 'pilot',
    name: 'パイロットランプ（確認表示灯）',
    short: 'PL',
    category: 'ランプ類',
    w: 24,
    h: 24,
    terminals: [
      { id: 'a', x: -8, y: 18 },
      { id: 'b', x: 8, y: 18 },
    ],
    sim: { type: 'pilot', a: 'a', b: 'b' },
    desc: '端子 a、b（極性なし）。plMode で点灯方式（always＝常時点灯：L と N の間、same＝同時点滅：負荷と並列、opposite＝異時点滅：スイッチと並列）を指定する',
  },
  switch: {
    kind: 'switch',
    name: '片切スイッチ',
    short: 'S',
    category: 'スイッチ',
    w: 36,
    h: 24,
    terminals: [
      { id: 'a', x: -26, y: 0 },
      { id: 'b', x: 26, y: 0 },
    ],
    sim: { type: 'switch', states: ONOFF('a', 'b') },
    desc: '端子 a、b（極性なし）。片方に非接地側（黒）、もう片方から帰り線',
  },
  switchH: {
    kind: 'switchH',
    name: '位置表示灯内蔵スイッチ（H）',
    short: 'H',
    category: 'スイッチ',
    w: 36,
    h: 24,
    terminals: [
      { id: 'a', x: -26, y: 0 },
      { id: 'b', x: 26, y: 0 },
    ],
    sim: { type: 'switch', states: ONOFF('a', 'b'), indicator: { a: 'a', b: 'b', litWhen: 'off' } },
    desc: '表示灯が接点と並列（切で点灯）。端子 a、b で、結線は片切スイッチと同じ',
  },
  switchL: {
    kind: 'switchL',
    name: '確認表示灯内蔵スイッチ（L）',
    short: 'L',
    category: 'スイッチ',
    w: 36,
    h: 32,
    terminals: [
      { id: '0', x: -26, y: 0 },
      { id: '1', x: 26, y: -8 },
      { id: '3', x: 26, y: 8, needsN: true },
    ],
    sim: {
      type: 'switch',
      states: ONOFF('0', '1'),
      indicator: { a: '1', b: '3', litWhen: 'on' },
    },
    desc: '端子 0、1、3。0 と 1 が接点、表示灯は 1 と 3 の間（入で点灯）。0＝非接地側、1＝負荷へ、3＝接地側',
  },
  switch3: {
    kind: 'switch3',
    name: '3路スイッチ',
    short: '3路',
    category: 'スイッチ',
    w: 36,
    h: 32,
    terminals: [
      { id: '0', x: -26, y: 0 },
      { id: '1', x: 26, y: -8 },
      { id: '3', x: 26, y: 8 },
    ],
    sim: {
      type: 'switch',
      states: [
        { name: '0-1', closed: [['0', '1']] },
        { name: '0-3', closed: [['0', '3']] },
      ],
    },
    desc: '端子 0（共通）、1、3。0 が 1 か 3 に切り替わる。3路どうしは 1 と 1、3 と 3 を結ぶ',
  },
  switch4: {
    kind: 'switch4',
    name: '4路スイッチ',
    short: '4路',
    category: 'スイッチ',
    w: 36,
    h: 32,
    terminals: [
      { id: '1', x: -26, y: -8 },
      { id: '3', x: -26, y: 8 },
      { id: '2', x: 26, y: -8 },
      { id: '4', x: 26, y: 8 },
    ],
    sim: {
      type: 'switch',
      states: [
        { name: '1-2/3-4', closed: [['1', '2'], ['3', '4']] },
        { name: '1-4/2-3', closed: [['1', '4'], ['2', '3']] },
      ],
    },
    desc: '端子 1、2、3、4。「1-2 と 3-4（まっすぐ）」と「1-4 と 2-3（たすき掛け）」が切り替わる',
  },
  outlet: {
    kind: 'outlet',
    name: '埋込コンセント',
    short: 'コンセント',
    category: 'コンセント',
    w: 36,
    h: 36,
    terminals: [
      { id: 'W', x: -9, y: 22, pol: 'W' },
      { id: 'L', x: 9, y: 22 },
    ],
    sim: { type: 'outlet', a: 'L', b: 'W' },
    desc: '端子 W＝接地側極（白、「W」と表示）、L＝非接地側（黒）',
  },
  outletE: {
    kind: 'outletE',
    name: '接地極付コンセント（E、EET）',
    short: 'コンセントE',
    category: 'コンセント',
    w: 36,
    h: 36,
    terminals: [
      { id: 'W', x: -9, y: 22, pol: 'W' },
      { id: 'L', x: 9, y: 22 },
      { id: 'E', x: 24, y: 0, pol: 'E' },
    ],
    sim: { type: 'outlet', a: 'L', b: 'W' },
    desc: '端子 W＝接地側極（白）、L＝非接地側（黒）、E＝接地極（緑の接地線）',
  },
  outlet250: {
    kind: 'outlet250',
    name: '接地極付コンセント 20A250V',
    short: '250V',
    category: 'コンセント',
    w: 36,
    h: 36,
    terminals: [
      { id: 'X', x: -9, y: 22 },
      { id: 'Y', x: 9, y: 22 },
      { id: 'E', x: 24, y: 0, pol: 'E' },
    ],
    sim: { type: 'outlet', a: 'X', b: 'Y' },
    desc: '200V 用。端子 X、Y（極性なし）、E＝接地極（緑）',
  },
  outletExposed: {
    kind: 'outletExposed',
    name: '露出形コンセント',
    short: '露出コン',
    category: 'コンセント',
    w: 40,
    h: 40,
    terminals: [
      { id: 'W', x: -9, y: 26, pol: 'W' },
      { id: 'L', x: 9, y: 26 },
    ],
    sim: { type: 'outlet', a: 'L', b: 'W' },
    desc: '端子 W＝接地側（白）、L＝非接地側（黒）',
  },
  autoBlink: {
    kind: 'autoBlink',
    name: '自動点滅器（端子台で代用）',
    short: '自動点滅器',
    category: '端子台',
    w: 44,
    h: 70,
    terminals: [
      { id: '1', x: 22, y: -20 },
      { id: '2', x: 22, y: 0, pol: 'W' },
      { id: '3', x: 22, y: 20 },
    ],
    sim: {
      type: 'switch',
      states: [
        { name: '明', closed: [] },
        { name: '暗', closed: [['1', '3']] },
      ],
      supply: ['1', '2'],
    },
    desc: '端子台 1＝非接地側（黒）、2＝接地側（白）、3＝負荷（ランプ類）へ。暗いとき 1 と 3 がつながる（R8 上 No.13 の公式解答）',
  },
  timeSwitch: {
    kind: 'timeSwitch',
    name: 'タイムスイッチ（端子台で代用）',
    short: 'TS',
    category: '端子台',
    w: 44,
    h: 70,
    terminals: [
      { id: 'S1', x: 22, y: -20 },
      { id: 'S2', x: 22, y: 0, pol: 'W' },
      { id: 'L1', x: 22, y: 20 },
    ],
    sim: {
      type: 'switch',
      states: [
        { name: '切', closed: [] },
        { name: '入', closed: [['S1', 'L1']] },
      ],
      supply: ['S1', 'S2'],
    },
    desc: '端子台 S1＝非接地側（黒）、S2＝接地側（白）、L1＝負荷へ。負荷の白は S2 からつないでよい（R8 上 No.3 の公式解答）',
  },
  remoteRelay: {
    kind: 'remoteRelay',
    name: 'リモコンリレー（端子台で代用）',
    short: 'RY',
    category: '端子台',
    w: 44,
    h: 44,
    terminals: [
      { id: 'a', x: 22, y: -10 },
      { id: 'b', x: 22, y: 10 },
    ],
    sim: { type: 'switch', states: ONOFF('a', 'b') },
    desc: '端子台の 2 端子（極性なし）。片切スイッチと同じに結線する（R8 上 No.8 の公式解答）。記号はリモコンスイッチの記号（イ、ロ…）にそろえる',
  },
  block: {
    kind: 'block',
    name: '端子台（汎用）',
    short: '端子台',
    category: '端子台',
    w: 44,
    h: 70,
    terminals: [],
    sim: { type: 'none' },
    desc: 'ほかに当てはまらない端子台。terminals に端子名を並べる。回路チェックでは内部の動作を考えない',
  },
  motor: {
    kind: 'motor',
    name: '電動機（三相、施工省略）',
    short: 'M',
    category: 'その他',
    w: 40,
    h: 40,
    terminals: [
      { id: 'U', x: -12, y: -26 },
      { id: 'V', x: 0, y: -26 },
      { id: 'W', x: 12, y: -26 },
    ],
    sim: { type: 'none' },
    desc: '三相 200V の電動機。端子 U、V、W',
  },
  ground: {
    kind: 'ground',
    name: '接地極（ED、ET）',
    short: '接地',
    category: 'その他',
    w: 30,
    h: 30,
    terminals: [{ id: 'E', x: 0, y: -18, pol: 'E' }],
    sim: { type: 'none' },
    desc: '接地極、接地端子。端子 E に緑の接地線',
  },
};

export function deviceDef(kind: DeviceKind): DeviceDef {
  return DEVICE_DEFS[kind];
}

/** 汎用の端子台は端子の数が変わるので、器具ごとに端子を求める */
export function terminalDefs(device: Pick<Device, 'kind' | 'terminals'>): TerminalDef[] {
  if (device.kind === 'block') {
    const names = device.terminals && device.terminals.length > 0 ? device.terminals : ['1', '2', '3'];
    const top = -((names.length - 1) * 20) / 2;
    return names.map((id, i) => ({ id, x: 22, y: top + i * 20 }));
  }
  return DEVICE_DEFS[device.kind].terminals;
}

export function deviceSize(device: Pick<Device, 'kind' | 'terminals'>): { w: number; h: number } {
  const def = DEVICE_DEFS[device.kind];
  if (device.kind === 'block') {
    const n = terminalDefs(device).length;
    return { w: def.w, h: Math.max(40, n * 20 + 20) };
  }
  return { w: def.w, h: def.h };
}

export function rotate(p: Point, rot: Rotation): Point {
  switch (rot) {
    case 90:
      return { x: -p.y, y: p.x };
    case 180:
      return { x: -p.x, y: -p.y };
    case 270:
      return { x: p.y, y: -p.x };
    default:
      return { x: p.x, y: p.y };
  }
}

export function terminalPos(device: Device, terminalId: string): Point | undefined {
  const t = terminalDefs(device).find((d) => d.id === terminalId);
  if (!t) return undefined;
  const r = rotate(t, device.rotation);
  return { x: device.x + r.x, y: device.y + r.y };
}

export function hasTerminal(device: Device, terminalId: string): boolean {
  return terminalDefs(device).some((t) => t.id === terminalId);
}

export const CATEGORIES: Category[] = ['電源', 'ランプ類', 'スイッチ', 'コンセント', '端子台', 'その他'];

export function isLampKind(kind: DeviceKind): boolean {
  return DEVICE_DEFS[kind].sim.type === 'lamp';
}

export function isSwitchKind(kind: DeviceKind): boolean {
  return DEVICE_DEFS[kind].sim.type === 'switch';
}
