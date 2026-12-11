// «Що нового»: a versioned changelog for tutors. kv 'news:<tutor>' holds the last version a tutor has seen.
// Each tutor gets a new entry once: under their next message or button, or from the cron, whichever comes first.
import { Form, formKb, formOf, T } from './form';
import { Env, send } from './tg';

export const NEWS: { v: number; text: (f: Form) => string }[] = [
  {
    v: 3,
    text: (f) => `<b>Що нового в Дзвонику</b>

1. «Репетиторка» чи «репетитор»: обери в «Налаштування», і я писатиму про тебе учням правильно. ${f ? `Зараз обрано: «${T(f).nom}».` : 'Можна просто тут, кнопкою нижче.'}
2. Разовий урок, лише цього разу: кнопка «+ Разовий урок» на екранах «Сьогодні» і «Тиждень», тап на вільну годину в тижні або <code>додай Марку урок у суботу о 12</code>. Разові уроки позначені в розкладі.
3. Учні без постійного часу: <code>Марк, 450</code>, і учень сам обирає час із твоїх вільних годин, а ти підтверджуєш.`,
  },
];
export const NEWS_V = Math.max(...NEWS.map((n) => n.v));

/** The message for a tutor: the newest entry, the Mini App button, and the form buttons while the form is not chosen. */
export function newsMessage(env: Env, t: { form?: string | null }) {
  const f = formOf(t), entry = NEWS.find((n) => n.v === NEWS_V)!;
  const rows: unknown[][] = [];
  if (env.PUBLIC_URL) rows.push([{ text: 'Відкрити Дзвоник', web_app: { url: `${env.PUBLIC_URL}/app/` } }]);
  // NULL = the column exists and nothing is chosen; a row without the column (before the migration) cannot save a choice.
  if (t.form === null) rows.push(...formKb('fm').inline_keyboard);
  return { text: entry.text(f), markup: rows.length ? { inline_keyboard: rows } : undefined };
}

/** The claim: one statement that moves 'news:<id>' up to NEWS_V only for a tutor with active students who has not seen it.
 *  Changes = 1 means this caller sends it; nobody else will. */
export const claimNews = (env: Env, tid: number) => env.DB.prepare(
  `INSERT INTO kv(k, v) SELECT ?, ? WHERE EXISTS (SELECT 1 FROM students WHERE tutor_id = ? AND active = 1)
   ON CONFLICT(k) DO UPDATE SET v = excluded.v WHERE CAST(kv.v AS INTEGER) < CAST(excluded.v AS INTEGER)`).bind(`news:${tid}`, String(NEWS_V), tid);

/** Sends the news to this tutor if it is new for them. With the form buttons inside, the separate form question is not needed. */
export async function newsOnce(env: Env, t: { id: number; form?: string | null }): Promise<boolean> {
  if (!(await claimNews(env, t.id).run()).meta.changes) return false;
  const m = newsMessage(env, t);
  if (t.form === null) await env.DB.prepare('INSERT OR IGNORE INTO kv(k, v) VALUES(?, ?)').bind(`fq:${t.id}`, String(Date.now())).run();
  await send(env, t.id, m.text, m.markup);
  return true;
}
