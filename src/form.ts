// How the bot writes about the tutor: «репетиторка» or «репетитор» (tutors.form 'f' / 'm'; NULL or no column yet = not chosen).
// Every text that names the tutor or uses a gendered word about the tutor goes through T() or g(). The bot speaks about itself
// in the masculine («записав», «нагадаю») because «Дзвоник» is masculine; students are never gendered.

import { b, kb } from './tg';

export type Form = 'f' | 'm' | null;
/** The form of a tutor row. A row read before the migration has no `form` at all and counts as not chosen. */
export const formOf = (t?: { form?: string | null } | null): Form => (t?.form === 'f' ? 'f' : t?.form === 'm' ? 'm' : null);

export type Noun = { nom: string; gen: string; dat: string; acc: string; ins: string };
const NOUN: Record<'f' | 'm' | 'n', Noun> = {
  f: { nom: 'репетиторка', gen: 'репетиторки', dat: 'репетиторці', acc: 'репетиторку', ins: 'репетиторкою' },
  m: { nom: 'репетитор', gen: 'репетитора', dat: 'репетитору', acc: 'репетитора', ins: 'репетитором' },
  // The last resort before the tutor chose; texts prefer a wording without the noun.
  n: { nom: 'репетитор(ка)', gen: 'репетитора(ки)', dat: 'репетитору(ці)', acc: 'репетитора(ку)', ins: 'репетитором(кою)' },
};
/** The noun in every case: T(form).nom «репетиторка», .gen «репетиторки», .dat «репетиторці», .acc «репетиторку», .ins «репетиторкою». */
export const T = (f: Form): Noun => NOUN[f ?? 'n'];
/** A wording about the tutor: masculine, feminine, and the neutral one used while the form is not chosen. */
export const g = (f: Form, m: string, fem: string, n: string) => (f === 'f' ? fem : f === 'm' ? m : n);
/** "Репетиторка" from "репетиторка". */
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const FORM_TEXT: Record<'f' | 'm', string> = { f: 'Репетиторка', m: 'Репетитор' };
/** The two buttons of the one-time question ('fm') and of the settings row ('fs'). */
export const formKb = (pre: 'fm' | 'fs') => kb([[b(FORM_TEXT.f, `${pre}:f`), b(FORM_TEXT.m, `${pre}:m`)]]);
/** Asked once per tutor: after /start, after the next message, or under the next morning digest (kv 'fq:<tutor>' marks it asked). */
export const FORM_ASK = 'Одне питання: як мені писати про тебе учням і батькам? Наприклад, «репетиторка підтвердила» чи «репетитор підтвердив». Змінити можна в «Налаштування».';
