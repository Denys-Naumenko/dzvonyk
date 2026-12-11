// A small D1 stand-in over node:sqlite, so chat flows and the cron can run in vitest at any chosen time.
// getBuiltinModule (Node 22.3+) keeps vite from trying to bundle node:sqlite.
const builtin = (name: string) => (globalThis as any).process.getBuiltinModule(name);

export async function makeDb(): Promise<D1Database> {
  const { DatabaseSync } = builtin('node:sqlite');
  const { readFileSync } = builtin('node:fs');
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const stmt = (sql: string, args: unknown[] = []): any => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return { prepare: (sql: string) => stmt(sql), batch: async (list: any[]) => { const out: any[] = []; for (const s of list) out.push(await s.run()); return out; } } as any;
}

export type Call = { method: string; body: any; file?: { name: string; text: string; bytes: Uint8Array } };

/** A fake Telegram: records every call, answers ok. */
export function fakeTelegram(calls: Call[]) {
  return async (url: string, init: any) => {
    const method = String(url).split('/').pop()!;
    let body: any = {}, file: Call['file'];
    if (init?.body instanceof FormData) {
      for (const [k, v] of init.body.entries()) {
        if (typeof v === 'string') body[k] = v;
        else { const bytes = new Uint8Array(await v.arrayBuffer()); file = { name: (v as File).name, text: new TextDecoder('utf-8', { ignoreBOM: true, fatal: false }).decode(bytes), bytes }; }
      }
    } else if (init?.body) body = JSON.parse(init.body);
    if (method !== 'getMe') calls.push({ method, body, file });
    return new Response(JSON.stringify({ ok: true, result: method === 'getMe' ? { username: 'dzv_test_bot' } : { message_id: 1 } }), { headers: { 'content-type': 'application/json' } });
  };
}
