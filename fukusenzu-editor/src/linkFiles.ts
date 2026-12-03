// 問題の URL から読み込んだファイルを、メモリにだけ置く。
// 保存（JSON・自動保存）には URL だけが残り、ページを開き直したら読み込み直す。

import { useSyncExternalStore } from 'react';
import type { RefFile } from './model/types.ts';

export type LinkState = { status: 'loading' } | { status: 'ok'; file: RefFile } | { status: 'error'; error: string };

const states = new Map<string, LinkState>();
const inflight = new Map<string, Promise<RefFile>>();
const listeners = new Set<() => void>();

function set(url: string, s: LinkState) {
  states.set(url, s);
  for (const l of listeners) l();
}

async function fetchViaServer(url: string): Promise<RefFile> {
  let res: Response;
  try {
    res = await fetch('/api/fetch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
  } catch {
    throw new Error('手元のサーバーに届きませんでした。URL からの読み込みには npm run dev のサーバーが要ります。');
  }
  const body = await res.json().catch(() => ({}) as Record<string, unknown>);
  if (!res.ok || typeof body.data !== 'string') {
    throw new Error(typeof body.error === 'string' ? body.error : `読み込めませんでした（${res.status}）。URL からの読み込みには npm run dev のサーバーが要ります。`);
  }
  return { name: String(body.name), mediaType: String(body.mediaType), data: body.data };
}

/** URL のファイルを返す。読み込み済みならそれを、読み込み中ならその結果を返す。前に失敗していたら読み込み直す */
export function loadLink(url: string): Promise<RefFile> {
  const s = states.get(url);
  if (s?.status === 'ok') return Promise.resolve(s.file);
  const running = inflight.get(url);
  if (running) return running;
  set(url, { status: 'loading' });
  const p = fetchViaServer(url)
    .then((file) => {
      set(url, { status: 'ok', file });
      return file;
    })
    .catch((e: Error) => {
      set(url, { status: 'error', error: e.message });
      throw e;
    })
    .finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}

/** AI に渡す前に、全部の URL のファイルをそろえる。1 つでも読めなければ、どの URL かを書いて失敗する */
export async function loadLinks(urls: string[]): Promise<RefFile[]> {
  return Promise.all(
    urls.map((u) =>
      loadLink(u).catch((e: Error) => {
        throw new Error(`${u} を読み込めませんでした：${e.message}`);
      }),
    ),
  );
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useLinkState(url: string): LinkState | undefined {
  return useSyncExternalStore(
    subscribe,
    () => states.get(url),
    () => undefined,
  );
}
