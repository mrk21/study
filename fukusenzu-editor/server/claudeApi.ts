// Vite の開発サーバー（とプレビューサーバー）に API を足すプラグイン。
//   GET  /api/health   claude CLI があるか
//   POST /api/convert  単線図（画像・PDF）→ 複線図
//   POST /api/review   複線図の添削
//   POST /api/fetch    問題の URL（PDF か画像）を取ってきて base64 で返す（ブラウザからは CORS で取れないため）
// 応答は NDJSON（1 行 1 イベント）で、進み具合を流してから最後に done か error を送る。

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import type { Attachment } from './runClaude.ts';
import { claudeVersion, runClaude } from './runClaude.ts';
import { fetchRef } from './fetchRef.ts';
import { convertPrompt, formatReport, retryPrompt, reviewPrompt, systemPrompt } from './prompts.ts';
import type { AiDoc, AiReview } from '../src/model/aiFormat.ts';
import { AI_DOC_SCHEMA, AI_REVIEW_SCHEMA, fromAiDoc, toAiDoc } from '../src/model/aiFormat.ts';
import { checkDoc } from '../src/model/check.ts';
import type { Doc } from '../src/model/types.ts';

const MAX_BODY = 40 * 1024 * 1024;

type Handler = (req: IncomingMessage, res: ServerResponse, next: () => void) => void;

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('送られたデータが大きすぎます（40MB まで）。'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('JSON を読めませんでした。'));
      }
    });
    req.on('error', reject);
  });
}

/** よそのサイトからこの API を呼ばれないようにする（サブスクリプションの使用量を守る） */
function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

function attachmentsOf(value: unknown): Attachment[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((a): a is Attachment => !!a && typeof a.data === 'string' && typeof a.mediaType === 'string')
    .map((a) => ({ name: String(a.name ?? 'file'), mediaType: a.mediaType, data: a.data }));
}

function startStream(res: ServerResponse): (obj: unknown) => void {
  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-cache',
    'X-Accel-Buffering': 'no',
  });
  return (obj) => {
    if (!res.writableEnded) res.write(JSON.stringify(obj) + '\n');
  };
}

interface CommonBody {
  model?: string;
  effort?: string;
}

async function handleConvert(body: Record<string, unknown>, send: (o: unknown) => void, signal: AbortSignal): Promise<void> {
  const files = attachmentsOf(body.files);
  if (files.length === 0) throw new Error('単線図の画像か PDF を選んでください。');
  const conditions = String(body.conditions ?? '');
  const { model, effort } = body as CommonBody;
  const retry = body.retry !== false;
  const system = systemPrompt();
  const onProgress = (p: unknown) => send({ type: 'progress', ...(p as object) });

  send({ type: 'status', message: '単線図を読んで複線図を作っています…' });
  const first = await runClaude({ system, text: convertPrompt(conditions), attachments: files, schema: AI_DOC_SCHEMA, model, effort, signal, onProgress });
  let costUsd = first.costUsd ?? 0;
  let ai = first.structured as AiDoc;
  let { doc, warnings } = fromAiDoc(ai);
  let errors = checkDoc(doc).issues.filter((i) => i.level === 'error');
  let attempts = 1;

  if (retry && errors.length > 0) {
    send({ type: 'status', message: `回路チェックでエラーが ${errors.length} 件ありました。AI に直してもらっています…` });
    const second = await runClaude({
      system,
      text: retryPrompt(conditions, ai, errors.map((e) => e.message)),
      attachments: files,
      schema: AI_DOC_SCHEMA,
      model,
      effort,
      signal,
      onProgress,
    });
    costUsd += second.costUsd ?? 0;
    attempts = 2;
    const ai2 = second.structured as AiDoc;
    const next = fromAiDoc(ai2);
    const errors2 = checkDoc(next.doc).issues.filter((i) => i.level === 'error');
    if (errors2.length <= errors.length) {
      ai = ai2;
      doc = next.doc;
      warnings = next.warnings;
      errors = errors2;
    } else {
      warnings.push('2 回目の出力のほうがエラーが多かったので、1 回目の出力を使いました。');
    }
  }
  send({ type: 'done', doc, warnings, notes: ai.notes ?? '', attempts, errorCount: errors.length, costUsd, model: first.model });
}

async function handleReview(body: Record<string, unknown>, send: (o: unknown) => void, signal: AbortSignal): Promise<void> {
  const doc = body.doc as Doc | undefined;
  if (!doc || !Array.isArray(doc.devices) || !Array.isArray(doc.wires)) throw new Error('複線図のデータがありません。');
  const { model, effort } = body as CommonBody;
  const files = attachmentsOf(doc.reference);
  const { ai, ids } = toAiDoc(doc);
  const report = checkDoc(doc);
  send({ type: 'status', message: '複線図を添削しています…' });
  const r = await runClaude({
    system: systemPrompt(),
    text: reviewPrompt(doc.conditions ?? '', ai, formatReport(report, ids), files.length > 0),
    attachments: files,
    schema: AI_REVIEW_SCHEMA,
    model,
    effort,
    signal,
    onProgress: (p) => send({ type: 'progress', ...p }),
  });
  const review = r.structured as AiReview;
  const findings = (review.findings ?? []).map((f) => ({
    ...f,
    targets: (f.targets ?? []).map((t) => ids.toLong.get(t) ?? t),
  }));
  send({ type: 'done', review: { ...review, findings }, costUsd: r.costUsd, model: r.model });
}

const handler: Handler = (req, res, next) => {
  const url = req.url ?? '';
  if (!url.startsWith('/api/')) return next();
  if (!sameOrigin(req)) {
    res.statusCode = 403;
    res.end('forbidden');
    return;
  }
  if (req.method === 'GET' && url === '/api/health') {
    claudeVersion()
      .then((version) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, version, apiKeyIgnored: !!process.env.ANTHROPIC_API_KEY }));
      })
      .catch((e: Error) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: false, error: e.message }));
      });
    return;
  }
  if (req.method === 'POST' && url === '/api/fetch') {
    handleFetch(req, res);
    return;
  }
  const route = req.method === 'POST' && (url === '/api/convert' ? handleConvert : url === '/api/review' ? handleReview : undefined);
  if (!route) {
    res.statusCode = 404;
    res.end('not found');
    return;
  }
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
    res.statusCode = 415;
    res.end('application/json only');
    return;
  }
  const ac = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) ac.abort();
  });
  readJson(req)
    .then((body) => {
      const send = startStream(res);
      return route(body as Record<string, unknown>, send, ac.signal)
        .catch((e: Error) => send({ type: 'error', message: e.message }))
        .finally(() => res.end());
    })
    .catch((e: Error) => {
      res.statusCode = 400;
      res.end(e.message);
    });
};

function handleFetch(req: IncomingMessage, res: ServerResponse) {
  const reply = (status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  };
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return reply(415, { error: 'application/json only' });
  const ac = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) ac.abort();
  });
  readJson(req)
    .then((body) => fetchRef(String((body as { url?: unknown }).url ?? ''), ac.signal))
    .then((file) => reply(200, file))
    .catch((e: Error) => reply(400, { error: e.message }));
}

export function claudeApi(): Plugin {
  return {
    name: 'fukusenzu-claude-api',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}
