// 問題の URL（PDF か画像）を手元のサーバーで取ってくる。
// ブラウザから直接 fetch すると、よそのサイトは CORS で断られることが多いため、サーバーが代わりに取る。
// 中身は保存せず、そのまま base64 で返す（ブラウザ側がメモリに置く）。

export const MAX_FETCH = 20 * 1024 * 1024;
const TIMEOUT_MS = 30_000;

export interface FetchedFile {
  name: string;
  mediaType: string;
  data: string;
}

/** 先頭のバイト列から種類を決める（サーバーの Content-Type は当てにしない） */
function sniff(b: Uint8Array): string | undefined {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (ascii(0, 5) === '%PDF-') return 'application/pdf';
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return undefined;
}

function fileName(u: URL): string {
  const last = u.pathname.split('/').filter(Boolean).pop();
  try {
    return last ? decodeURIComponent(last) : u.hostname;
  } catch {
    return last ?? u.hostname;
  }
}

export async function fetchRef(raw: string, signal: AbortSignal): Promise<FetchedFile> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('URL の形になっていません。');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('http:// か https:// の URL だけ読み込めます。');

  let res: Response;
  try {
    res = await fetch(url, { redirect: 'follow', signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) });
  } catch (e) {
    const err = e as Error;
    throw new Error(err.name === 'TimeoutError' ? '30 秒たっても読み込めませんでした。' : `読み込めませんでした：${err.message}`);
  }
  if (!res.ok || !res.body) throw new Error(`読み込めませんでした（HTTP ${res.status}）。`);
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > MAX_FETCH) throw new Error('ファイルが大きすぎます（20MB まで）。');

  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_FETCH) {
      await reader.cancel();
      throw new Error('ファイルが大きすぎます（20MB まで）。');
    }
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks);
  const mediaType = sniff(bytes);
  if (!mediaType) {
    throw new Error('PDF か画像（PNG・JPEG・WebP）ではありませんでした。Web ページの URL なら、ページの中の PDF の URL を入れてください。');
  }
  return { name: fileName(new URL(res.url || url)), mediaType, data: bytes.toString('base64') };
}
