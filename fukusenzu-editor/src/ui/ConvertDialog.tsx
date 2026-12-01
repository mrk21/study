import { useRef, useState } from 'react';
import type { Doc, RefFile } from '../model/types.ts';
import type { AiSettings, ConvertDone, ProgressEvent } from '../api.ts';
import { convertApi, formatProgress, readFileAsRef } from '../api.ts';

interface Props {
  doc: Doc;
  settings: AiSettings;
  onLoaded(doc: Doc): void;
  onClose(): void;
}

export function ConvertDialog({ doc, settings, onLoaded, onClose }: Props) {
  const [files, setFiles] = useState<RefFile[]>(doc.reference);
  const [conditions, setConditions] = useState(doc.conditions);
  const [retry, setRetry] = useState(true);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState<ProgressEvent | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ConvertDone | null>(null);
  const acRef = useRef<AbortController | null>(null);

  const run = async () => {
    setRunning(true);
    setError('');
    setResult(null);
    setProgress(null);
    const ac = new AbortController();
    acRef.current = ac;
    try {
      const done = await convertApi(
        files,
        conditions,
        retry,
        settings,
        (e) => {
          if (e.type === 'status') setStatus(e.message);
          else setProgress(e);
        },
        ac.signal,
      );
      setResult(done);
      onLoaded({ ...done.doc, reference: files, conditions });
    } catch (e) {
      setError(ac.signal.aborted ? '中止しました。' : (e as Error).message);
    } finally {
      setRunning(false);
      acRef.current = null;
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h3>単線図から複線図を作る（AI）</h3>
        <p className="muted small">claude -p（サブスクリプション）で変換します。今の複線図は置き換わります（Ctrl+Z で戻せます）。1〜数分かかります。</p>
        <label>
          単線図（画像か PDF、複数可）
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf"
            multiple
            disabled={running}
            onChange={async (e) => {
              const list = e.target.files;
              if (list) setFiles([...files, ...(await Promise.all([...list].map(readFileAsRef)))]);
            }}
          />
        </label>
        <ul className="small">
          {files.map((f, i) => (
            <li key={i}>
              {f.name}{' '}
              <button type="button" className="small-btn" disabled={running} onClick={() => setFiles(files.filter((_, k) => k !== i))}>
                外す
              </button>
            </li>
          ))}
        </ul>
        <label>
          施工条件のメモ（任意）
          <textarea rows={4} value={conditions} disabled={running} onChange={(e) => setConditions(e.target.value)} placeholder="例：A はリングスリーブ、B は差込形コネクタ" />
        </label>
        <label className="check">
          <input type="checkbox" checked={retry} disabled={running} onChange={(e) => setRetry(e.target.checked)} />
          回路チェックでエラーが出たら、AI にもう一度直させる
        </label>
        {running && (
          <p className="status">
            <span className="spinner" /> {status} {formatProgress(progress)}
          </p>
        )}
        {error && <p className="error-text">{error}</p>}
        {result && (
          <div className="result">
            <p>
              読み込みました（AI の呼び出し {result.attempts} 回、回路チェックのエラー {result.errorCount} 件）。
              {result.costUsd !== undefined ? ` API 料金に換算した参考値：$${result.costUsd.toFixed(3)}` : ''}
            </p>
            {result.notes && (
              <>
                <h5>AI のメモ</h5>
                <p className="notes">{result.notes}</p>
              </>
            )}
            {result.warnings.length > 0 && (
              <>
                <h5>読み飛ばしたもの</h5>
                <ul className="small">
                  {result.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        <div className="row end">
          {running ? (
            <button type="button" onClick={() => acRef.current?.abort()}>
              中止
            </button>
          ) : (
            <>
              <button type="button" onClick={onClose}>
                閉じる
              </button>
              <button type="button" className="primary" disabled={files.length === 0} onClick={run}>
                変換する
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
