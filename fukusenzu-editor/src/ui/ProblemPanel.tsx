import { useEffect, useMemo, useState } from 'react';
import type { Cable, Doc, RefFile } from '../model/types.ts';
import { newId } from '../model/types.ts';
import { placeName } from '../model/check.ts';
import { readFileAsRef, refUrl } from '../api.ts';

interface Props {
  doc: Doc;
  onCommit(doc: Doc): void;
  onReplace(doc: Doc): void;
}

function RefView({ file, onRemove }: { file: RefFile; onRemove(): void }) {
  // URL の作成と解放を同じ effect で行う。useMemo で作ると、StrictMode の「外して付け直す」で
  // 解放だけが走り、リンクと表示が解放済みの URL を指したままになる。
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = refUrl(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  if (!url) return null;
  return (
    <div className="ref-item">
      <div className="row between">
        <span className="small">{file.name}</span>
        <span className="row">
          <a href={url} target="_blank" rel="noreferrer" className="small">
            別タブで開く
          </a>
          <button type="button" className="small-btn" onClick={onRemove}>
            外す
          </button>
        </span>
      </div>
      {file.mediaType.startsWith('image/') ? <img src={url} alt={file.name} /> : <iframe src={url} title={file.name} />}
    </div>
  );
}

export function ProblemPanel({ doc, onCommit, onReplace }: Props) {
  const [adding, setAdding] = useState(false);
  const places = useMemo(() => {
    const list: string[] = [];
    for (const b of doc.boxes) list.push(b.id);
    const groups = new Set<string>();
    for (const d of doc.devices) {
      if (d.group) groups.add(d.group);
      else list.push(d.id);
    }
    for (const g of groups) list.push(`g:${g}`);
    return list;
  }, [doc.boxes, doc.devices]);

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    setAdding(true);
    try {
      const refs = await Promise.all([...files].map(readFileAsRef));
      onCommit({ ...doc, reference: [...doc.reference, ...refs] });
    } finally {
      setAdding(false);
    }
  };

  const setCable = (id: string, patch: Partial<Cable>) => onCommit({ ...doc, cables: doc.cables.map((c) => (c.id === id ? { ...c, ...patch } : c)) });

  return (
    <div className="panel-body">
      <h4>問題の単線図</h4>
      <p className="muted small">画像（PNG、JPEG）か PDF。AI の変換と添削で、AI に見せます。公式の試験問題の PDF（材料表・配線図・施工条件の 3 ページ）をそのまま入れても読めます。</p>
      <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" multiple onChange={(e) => addFiles(e.target.files)} disabled={adding} />
      {doc.reference.map((f, i) => (
        <RefView key={i} file={f} onRemove={() => onCommit({ ...doc, reference: doc.reference.filter((_, k) => k !== i) })} />
      ))}

      <h4>施工条件のメモ</h4>
      <textarea
        rows={5}
        value={doc.conditions}
        onChange={(e) => onReplace({ ...doc, conditions: e.target.value })}
        placeholder="例：A はリングスリーブ、B は差込形コネクタ。接地側は白、電源からスイッチまでの非接地側は黒。"
      />

      <h4>単線図のケーブル</h4>
      <p className="muted small">区間ごとのケーブル。回路チェックで、複線図の電線の本数と色を比べます。</p>
      <table className="cables">
        <thead>
          <tr>
            <th>から</th>
            <th>まで</th>
            <th>種類</th>
            <th>本数</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {doc.cables.map((c) => (
            <tr key={c.id}>
              {(['a', 'b'] as const).map((k) => (
                <td key={k}>
                  <select value={c[k]} onChange={(e) => setCable(c.id, { [k]: e.target.value })}>
                    {!places.includes(c[k]) && <option value={c[k]}>{placeName(doc, c[k])}</option>}
                    {places.map((p) => (
                      <option key={p} value={p}>
                        {placeName(doc, p)}
                      </option>
                    ))}
                  </select>
                </td>
              ))}
              <td>
                <input list="cable-specs" value={c.spec} onChange={(e) => setCable(c.id, { spec: e.target.value })} />
              </td>
              <td>
                <input type="number" min={1} max={9} value={c.count} onChange={(e) => setCable(c.id, { count: Math.max(1, Number(e.target.value)) })} />
              </td>
              <td>
                <button type="button" className="small-btn" onClick={() => onCommit({ ...doc, cables: doc.cables.filter((x) => x.id !== c.id) })}>
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <datalist id="cable-specs">
        {['VVF1.6-2C', 'VVF1.6-3C', 'VVF2.0-2C', 'VVF2.0-3C', 'EM-EEF2.0-2C', 'EM-EEF1.6-2C', 'VVR1.6-2C', 'VVR2.0-2C', 'IV1.6', 'E1.6'].map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <button
        type="button"
        disabled={places.length < 2}
        onClick={() => onCommit({ ...doc, cables: [...doc.cables, { id: newId('c'), a: places[0], b: places[1], spec: 'VVF1.6-2C', count: 1 }] })}
      >
        ケーブルを追加
      </button>
    </div>
  );
}
