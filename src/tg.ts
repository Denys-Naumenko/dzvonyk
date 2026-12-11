export interface Env { DB: D1Database; ASSETS: Fetcher; BOT_TOKEN: string; WEBHOOK_SECRET: string; TG_API?: string; PUBLIC_URL?: string }

export async function tg(env: Env, method: string, body: unknown): Promise<any> {
  const base = env.TG_API ?? 'https://api.telegram.org';
  // A network error on one message must not abort the whole update or cron run.
  const j: any = await fetch(`${base}/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }).then((r) => r.json()).catch((e) => ({ ok: false, description: String(e) }));
  if (!j.ok) console.log('tg error', method, JSON.stringify(j));
  return j;
}

/** Sends a file as a Telegram document: a multipart upload, since sendDocument takes no file body in JSON. */
export async function sendDocument(env: Env, chat: number, filename: string, content: string | Uint8Array, caption?: string, mime = 'text/csv') {
  const base = env.TG_API ?? 'https://api.telegram.org';
  const fd = new FormData();
  fd.append('chat_id', String(chat));
  if (caption) { fd.append('caption', caption); fd.append('parse_mode', 'HTML'); }
  fd.append('document', new Blob([content], { type: `${mime}; charset=utf-8` }), filename);
  const j: any = await fetch(`${base}/bot${env.BOT_TOKEN}/sendDocument`, { method: 'POST', body: fd })
    .then((r) => r.json()).catch((e) => ({ ok: false, description: String(e) }));
  if (!j.ok) console.log('tg error', 'sendDocument', JSON.stringify(j));
  return j;
}

export const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export type Btn = { text: string; callback_data: string };
export const kb = (rows: Btn[][]) => ({ inline_keyboard: rows });
export const b = (text: string, callback_data: string): Btn => ({ text, callback_data });

export function send(env: Env, chat: number, text: string, reply_markup?: unknown) {
  return tg(env, 'sendMessage', { chat_id: chat, text, parse_mode: 'HTML', reply_markup, link_preview_options: { is_disabled: true } });
}

export type Cat = 'kytsia' | 'bilyi' | 'kadet' | 'bantyk' | 'spliukh' | 'shpyhun';
/** A message with one of the cats as a picture. Falls back to plain text if the picture cannot be sent. */
export async function sendCat(env: Env, chat: number, cat: Cat, text: string, reply_markup?: unknown) {
  if (env.PUBLIC_URL && text.length < 1000) {
    const r = await tg(env, 'sendPhoto', { chat_id: chat, photo: `${env.PUBLIC_URL}/cats/${cat}.png?v=1`, caption: text, parse_mode: 'HTML', reply_markup });
    if (r.ok) return r;
  }
  return send(env, chat, text, reply_markup);
}

let botName = '';
export async function botUsername(env: Env): Promise<string> {
  if (!botName) botName = (await tg(env, 'getMe', {})).result?.username ?? 'bot';
  return botName;
}
