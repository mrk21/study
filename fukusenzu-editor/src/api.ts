// サーバー（Vite のプラグイン）の API を呼ぶ。応答は NDJSON で、最後の done か error で終わる。

import type { AiReview } from './model/aiFormat.ts';
import type { Doc, RefFile } from './model/types.ts';

export interface ProgressEvent {
  type: 'progress';
  elapsedMs: number;
  thinkingTokens: number;
  phase: 'starting' | 'thinking' | 'writing';
}

export interface StatusEvent {
  type: 'status';
  message: string;
}

export interface ConvertDone {
  type: 'done';
  doc: Doc;
  warnings: string[];
  notes: string;
  attempts: number;
  errorCount: number;
  costUsd?: number;
  model?: string;
}

export interface ReviewDone {
  type: 'done';
  review: AiReview;
  costUsd?: number;
  model?: string;
}

export type StreamEvent = ProgressEvent | StatusEvent;

export interface AiSettings {
  model: string;
  effort: string;
}

async function stream<T>(path: string, body: unknown, onEvent: (e: StreamEvent) => void, signal: AbortSignal): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`サーバーのエラー（${res.status}）：${await res.text()}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const ev = JSON.parse(line);
      if (ev.type === 'done') return ev as T;
      if (ev.type === 'error') throw new Error(ev.message);
      onEvent(ev);
    }
    if (done) break;
  }
  throw new Error('サーバーからの応答が途中で切れました。');
}

const opts = (s: AiSettings) => ({ ...(s.model ? { model: s.model } : {}), ...(s.effort ? { effort: s.effort } : {}) });

export function convertApi(files: RefFile[], conditions: string, retry: boolean, settings: AiSettings, onEvent: (e: StreamEvent) => void, signal: AbortSignal) {
  return stream<ConvertDone>('/api/convert', { files, conditions, retry, ...opts(settings) }, onEvent, signal);
}

export function reviewApi(doc: Doc, settings: AiSettings, onEvent: (e: StreamEvent) => void, signal: AbortSignal) {
  return stream<ReviewDone>('/api/review', { doc, ...opts(settings) }, onEvent, signal);
}

export async function healthApi(): Promise<{ ok: boolean; version?: string; error?: string; apiKeyIgnored?: boolean }> {
  try {
    const res = await fetch('/api/health');
    return await res.json();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export function readFileAsRef(file: File): Promise<RefFile> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const url = String(r.result);
      const comma = url.indexOf(',');
      resolve({ name: file.name, mediaType: file.type || 'application/octet-stream', data: url.slice(comma + 1) });
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export function refUrl(f: RefFile): string {
  const bin = atob(f.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: f.mediaType }));
}

export function formatProgress(p: ProgressEvent | null): string {
  if (!p) return '';
  const s = Math.round(p.elapsedMs / 1000);
  const phase = p.phase === 'thinking' ? `考え中（約 ${p.thinkingTokens} トークン）` : p.phase === 'writing' ? '出力中' : '起動中';
  return `${s} 秒・${phase}`;
}
