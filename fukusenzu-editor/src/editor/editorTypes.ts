import type { Device, DeviceKind } from '../model/types.ts';

export type SelectionType = 'device' | 'box' | 'joint' | 'wire' | 'region';
export type Selection = { type: SelectionType; id: string } | null;

export type PlaceItem =
  | { kind: 'device'; device: DeviceKind; preset?: Partial<Device> }
  | { kind: 'box'; box: 'joint' | 'outlet' }
  | { kind: 'region' };

export type Tool = { mode: 'select' } | { mode: 'wire' } | { mode: 'place'; item: PlaceItem };
