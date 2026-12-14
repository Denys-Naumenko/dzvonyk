import { handleApi, safeEqual } from './api';
import { handleUpdate } from './bot';
import { cron } from './core';
import { Env, tg } from './tg';

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/tg' && req.method === 'POST') {
      if (!safeEqual(req.headers.get('x-telegram-bot-api-secret-token'), env.WEBHOOK_SECRET)) return new Response('no', { status: 403 });
      const update = await req.json();
      ctx.waitUntil(handleUpdate(env, update).catch((e) => console.log('update failed', e?.stack ?? e)));
      return new Response('ok');
    }
    // One-time wiring after deploy: tells Telegram where the bot lives and adds the Mini App button.
    if (url.pathname === '/setup') {
      if (!safeEqual(url.searchParams.get('key'), env.WEBHOOK_SECRET)) return new Response('no', { status: 403 });
      const out = [
        await tg(env, 'setWebhook', { url: `${url.origin}/tg`, secret_token: env.WEBHOOK_SECRET, allowed_updates: ['message', 'callback_query'] }),
        await tg(env, 'setChatMenuButton', { menu_button: { type: 'web_app', text: 'Дзвоник', web_app: { url: `${url.origin}/app/` } } }),
        await tg(env, 'setMyCommands', { commands: [{ command: 'start', description: 'Почати' }, { command: 'help', description: 'Що я вмію' }, { command: 'week', description: 'Тиждень' }, { command: 'book', description: 'Записатись на урок (учням без постійного часу)' }, { command: 'export', description: 'Забрати свої дані' }, { command: 'cats', description: 'Котики, які тут працюють' }, { command: 'demo', description: 'Демо з тестовими даними' }] }),
      ];
      return Response.json(out.map((x) => x.ok === true));
    }
    if (url.pathname.startsWith('/api/')) return handleApi(env, req, url.pathname);
    return env.ASSETS.fetch(req);
  },
  async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(cron(env, Date.now()));
  },
};
