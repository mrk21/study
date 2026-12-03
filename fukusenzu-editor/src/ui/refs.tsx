// 問題のファイル（画像・PDF）の表示と、URL の入力。「問題」タブと変換の画面で使う。

import { useEffect, useState } from 'react';
import type { RefFile } from '../model/types.ts';
import { isWebUrl } from '../model/types.ts';
import { refUrl } from '../api.ts';
import { loadLink, useLinkState } from '../linkFiles.ts';

/** ファイルの blob URL。作成と解放を同じ effect で行う（useMemo で作ると、StrictMode の付け直しで解放だけが走る） */
function useBlobUrl(file: RefFile | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const u = refUrl(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

function Preview({ file, url }: { file: RefFile; url: string }) {
  return file.mediaType.startsWith('image/') ? <img src={url} alt={file.name} /> : <iframe src={url} title={file.name} />;
}

/** ファイルで入れたもの（JSON に中身ごと保存される） */
export function RefView({ file, onRemove, preview = true }: { file: RefFile; onRemove(): void; preview?: boolean }) {
  const url = useBlobUrl(file);
  return (
    <div className="ref-item">
      <div className="row between">
        <span className="small ref-name" title={file.name}>
          {file.name}
        </span>
        <span className="row">
          {url && (
            <a href={url} target="_blank" rel="noreferrer" className="small">
              別タブで開く
            </a>
          )}
          <button type="button" className="small-btn" onClick={onRemove}>
            外す
          </button>
        </span>
      </div>
      {preview && url && <Preview file={file} url={url} />}
    </div>
  );
}

/** URL で入れたもの（JSON には URL だけ。中身はメモリに置く） */
export function LinkView({ url, onRemove, preview = true }: { url: string; onRemove(): void; preview?: boolean }) {
  const st = useLinkState(url);
  useEffect(() => {
    if (!st) loadLink(url).catch(() => {});
  }, [url, st]);
  const file = st?.status === 'ok' ? st.file : undefined;
  const blob = useBlobUrl(file);
  return (
    <div className="ref-item">
      <div className="row between">
        <a href={url} target="_blank" rel="noopener noreferrer" className="small ref-name" title={url}>
          {shortUrl(url)}
        </a>
        <span className="row">
          {(!st || st.status === 'loading') && <span className="small muted">読み込み中…</span>}
          {st?.status === 'error' && (
            <button type="button" className="small-btn" onClick={() => loadLink(url).catch(() => {})}>
              読み込み直す
            </button>
          )}
          <button type="button" className="small-btn" onClick={onRemove}>
            外す
          </button>
        </span>
      </div>
      {st?.status === 'error' && <p className="small error-text">{st.error}</p>}
      {preview && file && blob && <Preview file={file} url={blob} />}
    </div>
  );
}

/** URL を 1 つずつ足す欄。http(s) 以外と、もう入っている URL は断る */
export function UrlInput({ existing, disabled, onAdd }: { existing: string[]; disabled?: boolean; onAdd(url: string): void }) {
  const [draft, setDraft] = useState('');
  const url = draft.trim();
  const error = !url ? '' : !isWebUrl(url) ? 'http:// か https:// で始まる URL を入れてください' : existing.includes(url) ? 'もう入っています' : '';
  const add = () => {
    if (!url || error) return;
    onAdd(url);
    setDraft('');
  };
  return (
    <div className="url-input">
      <div className="row">
        <input
          type="url"
          value={draft}
          disabled={disabled}
          placeholder="https://…（PDF か画像の URL）"
          aria-label="問題の URL"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') add();
          }}
        />
        <button type="button" onClick={add} disabled={disabled || !url || !!error}>
          URL を追加
        </button>
      </div>
      {error && <p className="small error-text">{error}</p>}
    </div>
  );
}

/** 長い URL を「ドメイン/…/最後の部分」にする。見分けたいのはたいてい末尾のファイル名なので */
export function shortUrl(s: string): string {
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\./, '');
    const segs = u.pathname.split('/').filter(Boolean);
    const tail = segs.length === 0 ? '' : segs.length === 1 ? `/${segs[0]}` : `/…/${segs[segs.length - 1]}`;
    return `${host}${tail}${u.search}`;
  } catch {
    return s;
  }
}
