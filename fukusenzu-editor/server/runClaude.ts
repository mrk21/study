// claude CLI（claude -p）を子プロセスで動かす。API キーではなく、ログイン済みのサブスクリプションを使う。
//
// - 入力は stream-json：画像（PNG、JPEG…）と PDF を base64 のまま渡せる。
// - 出力は --json-schema の構造化出力（result の structured_output）。
// - ツールは使わせない（--tools ""）。毎回空の一時ディレクトリで動かし、設定ファイルも読ませない。

import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

export interface Attachment {
  name: string;
  mediaType: string;
  /** base64 */
  data: string;
}

export interface Progress {
  elapsedMs: number;
  thinkingTokens: number;
  phase: 'starting' | 'thinking' | 'writing';
}

export interface RunOptions {
  system: string;
  text: string;
  attachments?: Attachment[];
  schema: object;
  model?: string;
  effort?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  onProgress?: (p: Progress) => void;
}

export interface RunResult {
  structured: unknown;
  costUsd?: number;
  durationMs?: number;
  model?: string;
}

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const MODEL_RE = /^[A-Za-z0-9._\-[\]]{1,80}$/;
const EFFORTS = new Set(['low', 'medium', 'high', 'xhigh', 'max']);

/**
 * 子プロセスに渡す環境変数。
 * - ANTHROPIC_API_KEY があると API 課金になるので外す（サブスクリプションを使うため）。
 * - Claude Code の中からサーバーを起動したときに入る、セッション固有の変数を外す。
 */
export function childEnv(src: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(src)) {
    if (k === 'ANTHROPIC_API_KEY') continue;
    if (k === 'CLAUDECODE' || k === 'CLAUDE_PID' || k === 'CLAUDE_EFFORT' || k.startsWith('CLAUDE_AGENT_SDK')) continue;
    if (k.startsWith('CLAUDE_CODE_') && k !== 'CLAUDE_CODE_OAUTH_TOKEN' && !k.startsWith('CLAUDE_CODE_USE_')) continue;
    env[k] = v;
  }
  return env;
}

export function claudeBin(): string {
  return process.env.CLAUDE_BIN || 'claude';
}

export async function claudeVersion(): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(claudeBin(), ['--version'], { env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (b: Buffer) => (out += b.toString()));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(`claude --version が失敗しました（${code}）`))));
  });
}

export async function runClaude(opts: RunOptions): Promise<RunResult> {
  const content: unknown[] = [];
  for (const a of opts.attachments ?? []) {
    if (IMAGE_TYPES.has(a.mediaType)) {
      content.push({ type: 'image', source: { type: 'base64', media_type: a.mediaType, data: a.data } });
    } else if (a.mediaType === 'application/pdf') {
      content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: a.data } });
    } else {
      throw new Error(`この形式のファイルは渡せません：${a.name}（${a.mediaType}）。PNG、JPEG、PDF にしてください。`);
    }
  }
  content.push({ type: 'text', text: opts.text });
  const message = JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n';

  const args = [
    '-p',
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--verbose',
    '--tools',
    '',
    '--no-session-persistence',
    '--setting-sources',
    '',
    '--system-prompt',
    opts.system,
    '--json-schema',
    JSON.stringify(opts.schema),
  ];
  if (opts.model) {
    if (!MODEL_RE.test(opts.model)) throw new Error(`モデル名が正しくありません：${opts.model}`);
    args.push('--model', opts.model);
  }
  if (opts.effort) {
    if (!EFFORTS.has(opts.effort)) throw new Error(`effort が正しくありません：${opts.effort}`);
    args.push('--effort', opts.effort);
  }

  const cwd = await mkdtemp(path.join(tmpdir(), 'fukusenzu-'));
  try {
    return await new Promise<RunResult>((resolve, reject) => {
      const started = Date.now();
      const child = spawn(claudeBin(), args, { cwd, env: childEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
      let buf = '';
      let stderr = '';
      let result: Record<string, unknown> | undefined;
      let thinkingTokens = 0;
      let phase: Progress['phase'] = 'starting';
      let settled = false;
      const finish = (err: Error | null, value?: RunResult) => {
        if (settled) return;
        settled = true;
        clearInterval(ticker);
        clearTimeout(timer);
        opts.signal?.removeEventListener('abort', onAbort);
        if (err) reject(err);
        else resolve(value as RunResult);
      };
      const report = () => opts.onProgress?.({ elapsedMs: Date.now() - started, thinkingTokens, phase });
      const ticker = setInterval(report, 1000);
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        finish(new Error(`claude が ${Math.round((opts.timeoutMs ?? 0) / 1000)} 秒以内に終わりませんでした。`));
      }, opts.timeoutMs ?? 10 * 60 * 1000);
      const onAbort = () => {
        child.kill('SIGTERM');
        finish(new Error('中止しました。'));
      };
      opts.signal?.addEventListener('abort', onAbort);
      if (opts.signal?.aborted) onAbort();

      child.on('error', (e: NodeJS.ErrnoException) => {
        finish(
          e.code === 'ENOENT'
            ? new Error(`claude コマンドが見つかりません（${claudeBin()}）。Claude Code をインストールするか、CLAUDE_BIN で場所を指定してください。`)
            : e,
        );
      });
      child.stderr.on('data', (b: Buffer) => {
        stderr = (stderr + b.toString()).slice(-4000);
      });
      child.stdout.on('data', (b: Buffer) => {
        buf += b.toString();
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          let ev: Record<string, unknown>;
          try {
            ev = JSON.parse(line);
          } catch {
            continue;
          }
          if (ev.type === 'system' && ev.subtype === 'thinking_tokens' && typeof ev.estimated_tokens === 'number') {
            thinkingTokens = ev.estimated_tokens;
            phase = 'thinking';
            report();
          } else if (ev.type === 'assistant') {
            phase = 'writing';
            report();
          } else if (ev.type === 'result') {
            result = ev;
          }
        }
      });
      child.on('close', (code) => {
        if (!result) {
          finish(new Error(`claude が結果を返しませんでした（終了コード ${code}）。${stderr.trim()}`));
          return;
        }
        if (result.is_error) {
          finish(new Error(`claude のエラー：${String(result.result ?? result.subtype ?? '')} ${stderr.trim()}`.trim()));
          return;
        }
        let structured = result.structured_output;
        if (structured === undefined && typeof result.result === 'string') {
          try {
            structured = JSON.parse(result.result);
          } catch {
            finish(new Error('claude の出力が JSON ではありませんでした。'));
            return;
          }
        }
        const usage = result.modelUsage as Record<string, unknown> | undefined;
        finish(null, {
          structured,
          costUsd: typeof result.total_cost_usd === 'number' ? result.total_cost_usd : undefined,
          durationMs: typeof result.duration_ms === 'number' ? result.duration_ms : undefined,
          model: usage ? Object.keys(usage).filter((m) => !m.includes('haiku')).join(', ') || Object.keys(usage).join(', ') : undefined,
        });
      });
      child.stdin.on('error', () => {
        /* 子プロセスが先に終了したとき */
      });
      child.stdin.end(message);
    });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
