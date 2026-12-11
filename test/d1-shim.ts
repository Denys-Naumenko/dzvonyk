// A small D1 stand-in over node:sqlite, so chat flows and the cron can run in vitest at any chosen time.
// getBuiltinModule (Node 22.3+) keeps vite from trying to bundle node:sqlite.
const builtin = (name: string) => (globalThis as any).process.getBuiltinModule(name);

export async function makeDb(): Promise<D1Database> {
  const { DatabaseSync } = builtin('node:sqlite');
  const { readFileSync } = builtin('node:fs');
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  // Workers Free allows 50 D1 queries per invocation; a batch counts as one. `queries` counts the same way.
  let queries = 0, inBatch = false;
  const count = () => { if (!inBatch) queries++; };
  const stmt = (sql: string, args: unknown[] = []): any => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    all: async () => { count(); return { results: db.prepare(sql).all(...args) }; },
    first: async () => { count(); return db.prepare(sql).get(...args) ?? null; },
    run: async () => { count(); const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  });
  const batch = async (list: any[]) => {
    count();
    inBatch = true;
    // Like D1: the whole batch is one transaction, rolled back when a statement fails.
    db.exec('BEGIN');
    try {
      const out: any[] = [];
      for (const s of list) out.push(await s.run());
      db.exec('COMMIT');
      return out;
    } catch (e) { db.exec('ROLLBACK'); throw e; } finally { inBatch = false; }
  };
  return { prepare: (sql: string) => stmt(sql), batch, exec: (sql: string) => db.exec(sql), __queries: () => queries, __reset: () => { queries = 0; } } as any;
}

/** D1 queries made through this shim since the last reset. */
export const queries = (db: D1Database) => (db as any).__queries() as number;
export const resetQueries = (db: D1Database) => (db as any).__reset();
/** Runs one invocation and returns how many D1 queries it made. */
export async function countQueries(db: D1Database, f: () => Promise<unknown>) {
  resetQueries(db);
  await f();
  return queries(db);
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
