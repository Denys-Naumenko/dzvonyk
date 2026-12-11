export interface Env { DB: D1Database; ASSETS: Fetcher; BOT_TOKEN: string; WEBHOOK_SECRET: string; TG_API?: string; PUBLIC_URL?: string; BOT_USERNAME?: string }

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

/** Telegram takes at most 4096 characters per message. */
export const MAX_TEXT = 4000;
/** Cuts an HTML text into pieces of at most `max` characters at line ends, so no piece ends inside a tag. Each line of our messages
 *  closes its own tags. A single line longer than `max` loses its tags and is cut as plain text. */
export function splitText(text: string, max = MAX_TEXT): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let cur = '';
  for (let line of text.split('\n')) {
    if (line.length > max) {
      const plain = line.replace(/<[^>]+>/g, '');
      if (cur) { out.push(cur); cur = ''; }
      for (let i = 0; i < plain.length; i += max) {
        // Never cut inside an entity such as &amp;.
        let piece = plain.slice(i, i + max);
        const amp = piece.lastIndexOf('&');
        if (amp > piece.length - 8 && !piece.slice(amp).includes(';') && i + max < plain.length) { piece = piece.slice(0, amp); i -= max - amp; }
        out.push(piece);
      }
      continue;
    }
    if (cur && cur.length + 1 + line.length > max) { out.push(cur); cur = ''; }
    cur = cur ? `${cur}\n${line}` : line;
  }
  if (cur) out.push(cur);
  return out;
}

/** Sends an HTML message; a long one goes as several messages, the buttons under the last. */
export async function send(env: Env, chat: number, text: string, reply_markup?: unknown) {
  const parts = splitText(text);
  let r: any;
  for (let i = 0; i < parts.length; i++)
    r = await tg(env, 'sendMessage', { chat_id: chat, text: parts[i], parse_mode: 'HTML', reply_markup: i === parts.length - 1 ? reply_markup : undefined, link_preview_options: { is_disabled: true } });
  return r;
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
/** The bot's @username for t.me links: BOT_USERNAME if set, otherwise asked once from Telegram. '' when Telegram did not answer:
 *  never cached, so the next call asks again, and callers say "try again" instead of building a link to someone else's bot. */
export async function botUsername(env: Env): Promise<string> {
  if (env.BOT_USERNAME) return env.BOT_USERNAME;
  if (!botName) { const u = (await tg(env, 'getMe', {}))?.result?.username; if (typeof u === 'string' && u) botName = u; }
  return botName;
}
