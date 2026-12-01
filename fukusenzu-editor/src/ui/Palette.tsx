import { CATEGORIES, DEVICE_DEFS } from '../model/devices.ts';
import type { PlaceItem, Tool } from '../editor/editorTypes.ts';

interface Props {
  tool: Tool;
  onPick(item: PlaceItem): void;
}

const same = (tool: Tool, item: PlaceItem) => {
  if (tool.mode !== 'place') return false;
  const t = tool.item;
  if (t.kind !== item.kind) return false;
  if (t.kind === 'device' && item.kind === 'device') return t.device === item.device;
  if (t.kind === 'box' && item.kind === 'box') return t.box === item.box;
  return true;
};

export function Palette({ tool, onPick }: Props) {
  const boxItems: { item: PlaceItem; name: string }[] = [
    { item: { kind: 'box', box: 'joint' }, name: 'ジョイントボックス（丸）' },
    { item: { kind: 'box', box: 'outlet' }, name: 'アウトレットボックス（四角）' },
    { item: { kind: 'region' }, name: '施工省略の枠' },
  ];
  return (
    <div className="palette">
      <h4>ボックス</h4>
      {boxItems.map(({ item, name }) => (
        <button key={name} type="button" className={same(tool, item) ? 'active' : ''} onClick={() => onPick(item)}>
          {name}
        </button>
      ))}
      {CATEGORIES.map((cat) => (
        <div key={cat}>
          <h4>{cat}</h4>
          {Object.values(DEVICE_DEFS)
            .filter((d) => d.category === cat)
            .map((d) => {
              const item: PlaceItem = { kind: 'device', device: d.kind };
              return (
                <button key={d.kind} type="button" title={d.desc} className={same(tool, item) ? 'active' : ''} onClick={() => onPick(item)}>
                  {d.name}
                </button>
              );
            })}
        </div>
      ))}
    </div>
  );
}
