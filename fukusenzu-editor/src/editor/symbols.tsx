// 器具の図記号（複線図用に簡略化したもの）。JIS の図記号そのものではない。
// 端子の位置は model/devices.ts の定義に合わせて描く。

import type { ReactNode } from 'react';
import type { Device, Rotation, WireColor } from '../model/types.ts';
import { deviceSize, terminalDefs } from '../model/devices.ts';

const STROKE = '#222';
const FONT = "'Noto Sans JP', 'Hiragino Sans', 'Yu Gothic', sans-serif";

/** 回転しても文字が立ったままになるテキスト */
function T(props: { x: number; y: number; rot: Rotation; size?: number; anchor?: 'start' | 'middle' | 'end'; weight?: number; children: ReactNode; fill?: string }) {
  const { x, y, rot, size = 11, anchor = 'middle', weight = 400, fill = STROKE } = props;
  return (
    <text
      x={x}
      y={y}
      fontSize={size}
      fontFamily={FONT}
      fontWeight={weight}
      textAnchor={anchor}
      dominantBaseline="central"
      fill={fill}
      transform={rot ? `rotate(${-rot} ${x} ${y})` : undefined}
    >
      {props.children}
    </text>
  );
}

const line = (x1: number, y1: number, x2: number, y2: number, key?: string) => (
  <line key={key} x1={x1} y1={y1} x2={x2} y2={y2} stroke={STROKE} strokeWidth={1.4} />
);

/** 円の本体から、真下（または真上）の端子までの引き出し線 */
const circleLeads = (r: number, terms: { x: number; y: number }[]) =>
  terms.map((t, i) => {
    const edge = Math.sqrt(Math.max(0, r * r - t.x * t.x)) * Math.sign(t.y);
    return line(t.x, edge, t.x, t.y, `l${i}`);
  });

function bodyFor(device: Device): ReactNode {
  const rot = device.rotation;
  const terms = terminalDefs(device);
  const { w, h } = deviceSize(device);
  const fill = '#fff';
  switch (device.kind) {
    case 'source100':
    case 'source200':
    case 'source3p': {
      const volt = device.kind === 'source100' ? '1φ2W 100V' : device.kind === 'source200' ? '200V' : '3φ3W 200V';
      return (
        <>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#fafafa" stroke={STROKE} strokeWidth={1.4} />
          <T x={-14} y={-8} rot={rot} size={12} weight={700}>
            電源
          </T>
          <T x={-14} y={9} rot={rot} size={8}>
            {volt}
          </T>
          {terms.map((t) => (
            <T key={t.id} x={t.x - 11} y={t.y} rot={rot} size={10} weight={700}>
              {t.id}
            </T>
          ))}
        </>
      );
    }
    case 'receptacle':
      return (
        <>
          {circleLeads(18, terms)}
          <circle r={18} fill={fill} stroke={STROKE} strokeWidth={1.6} />
          <T x={0} y={0} rot={rot} size={17} weight={700}>
            R
          </T>
        </>
      );
    case 'ceilingRd':
      return (
        <>
          {circleLeads(18, terms)}
          <circle r={18} fill={fill} stroke={STROKE} strokeWidth={1.6} />
          <T x={0} y={0} rot={rot} size={14} weight={700}>
            ( )
          </T>
        </>
      );
    case 'ceilingSq':
      return (
        <>
          {terms.map((t, i) => line(t.x, h / 2, t.x, t.y, `l${i}`))}
          <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={fill} stroke={STROKE} strokeWidth={1.6} />
          <T x={0} y={0} rot={rot} size={14} weight={700}>
            ( )
          </T>
        </>
      );
    case 'light':
      return (
        <>
          {circleLeads(12, terms)}
          <rect x={-w / 2} y={-5} width={w} height={10} fill={fill} stroke={STROKE} strokeWidth={1.4} />
          <circle r={12} fill={fill} stroke={STROKE} strokeWidth={1.4} />
        </>
      );
    case 'pilot':
      return (
        <>
          {circleLeads(11, terms)}
          <circle r={11} fill={fill} stroke={STROKE} strokeWidth={1.4} />
          <T x={0} y={0} rot={rot} size={8} weight={700}>
            PL
          </T>
        </>
      );
    case 'switch':
    case 'switchH':
    case 'switchL':
    case 'switch3':
    case 'switch4': {
      const suffix = { switch: '', switchH: 'H', switchL: 'L', switch3: '3', switch4: '4' }[device.kind];
      return (
        <>
          {terms.map((t, i) => line(Math.sign(t.x) * (w / 2), t.y, t.x, t.y, `l${i}`))}
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={4} fill={fill} stroke={STROKE} strokeWidth={1.4} />
          <circle cx={suffix ? -6 : 0} cy={0} r={5} fill={STROKE} />
          {suffix && (
            <T x={7} y={0} rot={rot} size={11} weight={700}>
              {suffix}
            </T>
          )}
          {device.kind !== 'switch' && device.kind !== 'switchH'
            ? terms.map((t) => (
                <T key={`n${t.id}`} x={t.x - Math.sign(t.x) * 13} y={t.y} rot={rot} size={7} fill="#555">
                  {t.id}
                </T>
              ))
            : null}
        </>
      );
    }
    case 'outlet':
    case 'outletE':
    case 'outlet250':
      return (
        <>
          {circleLeads(16, terms.filter((t) => t.id !== 'E'))}
          {terms.some((t) => t.id === 'E') && line(16, 0, 24, 0, 'le')}
          <circle r={16} fill={fill} stroke={STROKE} strokeWidth={1.6} />
          {line(-5, -7, -5, 7, 'b1')}
          {line(5, -7, 5, 7, 'b2')}
          {device.kind !== 'outlet' && (
            <T x={0} y={-10} rot={rot} size={7} weight={700}>
              {device.kind === 'outlet250' ? '250V' : 'E'}
            </T>
          )}
        </>
      );
    case 'outletExposed':
      return (
        <>
          {terms.map((t, i) => line(t.x, h / 2, t.x, t.y, `l${i}`))}
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={6} fill={fill} stroke={STROKE} strokeWidth={1.4} />
          <circle r={12} fill={fill} stroke={STROKE} strokeWidth={1.4} />
          {line(-4, -5, -4, 5, 'b1')}
          {line(4, -5, 4, 5, 'b2')}
        </>
      );
    case 'autoBlink':
    case 'timeSwitch':
    case 'remoteRelay':
    case 'block': {
      const title = { autoBlink: 'A', timeSwitch: 'TS', remoteRelay: 'RY', block: '端子台' }[device.kind];
      return (
        <>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#fafafa" stroke={STROKE} strokeWidth={1.4} />
          <T x={-10} y={0} rot={rot} size={device.kind === 'block' ? 8 : 11} weight={700}>
            {title}
          </T>
          {terms.map((t) => (
            <T key={t.id} x={t.x - 11} y={t.y} rot={rot} size={8} weight={700}>
              {t.id}
            </T>
          ))}
        </>
      );
    }
    case 'motor':
      return (
        <>
          {circleLeads(18, terms)}
          <circle r={18} fill={fill} stroke={STROKE} strokeWidth={1.6} />
          <T x={0} y={0} rot={rot} size={16} weight={700}>
            M
          </T>
        </>
      );
    case 'ground':
      return (
        <>
          {line(0, -18, 0, -2, 'v')}
          {line(-11, -2, 11, -2, 'g1')}
          {line(-7, 3, 7, 3, 'g2')}
          {line(-3, 8, 3, 8, 'g3')}
        </>
      );
  }
}

export function DeviceBody({ device }: { device: Device }) {
  return <g transform={`translate(${device.x} ${device.y}) rotate(${device.rotation})`}>{bodyFor(device)}</g>;
}

/** 器具の外形（回転後）。選択枠と記号の位置に使う */
export function deviceBounds(device: Device): { x: number; y: number; w: number; h: number } {
  const { w, h } = deviceSize(device);
  const terms = terminalDefs(device);
  let minX = -w / 2;
  let maxX = w / 2;
  let minY = -h / 2;
  let maxY = h / 2;
  for (const t of terms) {
    minX = Math.min(minX, t.x);
    maxX = Math.max(maxX, t.x);
    minY = Math.min(minY, t.y);
    maxY = Math.max(maxY, t.y);
  }
  const corners = [
    { x: minX, y: minY },
    { x: maxX, y: maxY },
  ].map((p) => {
    switch (device.rotation) {
      case 90:
        return { x: -p.y, y: p.x };
      case 180:
        return { x: -p.x, y: -p.y };
      case 270:
        return { x: p.y, y: -p.x };
      default:
        return p;
    }
  });
  const x0 = Math.min(corners[0].x, corners[1].x);
  const x1 = Math.max(corners[0].x, corners[1].x);
  const y0 = Math.min(corners[0].y, corners[1].y);
  const y1 = Math.max(corners[0].y, corners[1].y);
  return { x: device.x + x0, y: device.y + y0, w: x1 - x0, h: y1 - y0 };
}

export const WIRE_STYLE: Record<WireColor, { stroke: string; outline?: string }> = {
  black: { stroke: '#1a1a1a' },
  white: { stroke: '#ffffff', outline: '#8a8a8a' },
  red: { stroke: '#d4252f' },
  green: { stroke: '#1d8a3c' },
  any: { stroke: '#19b4d8' },
};

export { FONT };
