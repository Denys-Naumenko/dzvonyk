export interface Env { DB: D1Database; ASSETS: Fetcher; BOT_TOKEN: string; WEBHOOK_SECRET: string; TG_API?: string }

export async function tg(env: Env, method: string, body: unknown): Promise<any> {
  const base = env.TG_API ?? 'https://api.telegram.org';
  const r = await fetch(`${base}/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!j.ok) console.log('tg error', method, JSON.stringify(j));
  return j;
}

export const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export type Btn = { text: string; callback_data: string };
export const kb = (rows: Btn[][]) => ({ inline_keyboard: rows });
export const b = (text: string, callback_data: string): Btn => ({ text, callback_data });

export function send(env: Env, chat: number, text: string, reply_markup?: unknown) {
  return tg(env, 'sendMessage', { chat_id: chat, text, parse_mode: 'HTML', reply_markup, link_preview_options: { is_disabled: true } });
}

let botName = '';
export async function botUsername(env: Env): Promise<string> {
  if (!botName) botName = (await tg(env, 'getMe', {})).result?.username ?? 'bot';
  return botName;
}
