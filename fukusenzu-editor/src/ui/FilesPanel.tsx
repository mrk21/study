// ブラウザに保存してあるファイルの一覧。タブ（ウィンドウ）ごとに別のファイルを開ける。

import type { DocEntry } from '../storage.ts';

interface Props {
  docs: DocEntry[];
  currentId: string;
  onOpen(id: string): void;
  onNew(): void;
  onDuplicate(): void;
  onDelete(id: string): void;
}

const fmt = (t: number) =>
  new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function FilesPanel({ docs, currentId, onOpen, onNew, onDuplicate, onDelete }: Props) {
  return (
    <div className="panel-body">
      <p className="muted small">
        図はブラウザにファイルごとに自動保存されます。「別のタブ」で開くと、タブ（ウィンドウ）ごとに別のファイルを編集できます。ブラウザのデータを消すと、ここも消えます。残したい図は「保存」で JSON に書き出してください。
      </p>
      <div className="row">
        <button type="button" onClick={onNew}>
          新規
        </button>
        <a className="button-link" href="?new=1" target="_blank" rel="noopener">
          別のタブで新規
        </a>
        <button type="button" onClick={onDuplicate}>
          この図を複製
        </button>
      </div>
      <ul className="file-list">
        {docs.map((d) => {
          const current = d.id === currentId;
          return (
            <li key={d.id} className={current ? 'current' : ''}>
              <div className="file-title" title={d.title}>
                {current ? '▶ ' : ''}
                {d.title || '（無題）'}
              </div>
              <div className="row between">
                <span className="small muted">{fmt(d.updatedAt)}</span>
                <span className="row">
                  {!current && (
                    <button type="button" className="small-btn" onClick={() => onOpen(d.id)}>
                      開く
                    </button>
                  )}
                  <a className="small" href={`?doc=${encodeURIComponent(d.id)}`} target="_blank" rel="noopener">
                    別のタブ
                  </a>
                  {!current && (
                    <button
                      type="button"
                      className="small-btn danger"
                      onClick={() => {
                        if (confirm(`「${d.title || '無題'}」を削除しますか？（元に戻せません）`)) onDelete(d.id);
                      }}
                    >
                      削除
                    </button>
                  )}
                </span>
              </div>
            </li>
          );
        })}
        {docs.length === 0 && <li className="muted small">まだ保存したファイルはありません（描き始めると保存されます）。</li>}
      </ul>
    </div>
  );
}
