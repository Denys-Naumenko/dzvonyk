CREATE TABLE IF NOT EXISTS tutors(
  id INTEGER PRIMARY KEY, name TEXT,
  work_start INTEGER DEFAULT 540, work_end INTEGER DEFAULT 1260,
  dur INTEGER DEFAULT 60, deadline_h INTEGER DEFAULT 12,
  remind_day INTEGER DEFAULT 1, last_digest TEXT,
  hours TEXT, form TEXT);
CREATE TABLE IF NOT EXISTS students(
  id INTEGER PRIMARY KEY AUTOINCREMENT, tutor_id INTEGER NOT NULL, name TEXT NOT NULL,
  price INTEGER DEFAULT 0, code TEXT UNIQUE, balance INTEGER DEFAULT 0, active INTEGER DEFAULT 1,
  note TEXT DEFAULT '',
  dur INTEGER,
  icon TEXT DEFAULT '',
  pair INTEGER, pair_mode TEXT, bday TEXT
);
CREATE TABLE IF NOT EXISTS contacts(tg_id INTEGER, student_id INTEGER, PRIMARY KEY(tg_id, student_id));
CREATE TABLE IF NOT EXISTS regular(
  id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, weekday INTEGER, time_min INTEGER);
CREATE TABLE IF NOT EXISTS lessons(
  id INTEGER PRIMARY KEY AUTOINCREMENT, tutor_id INTEGER NOT NULL, student_id INTEGER NOT NULL,
  origin_ts INTEGER NOT NULL, start_ts INTEGER NOT NULL, status TEXT DEFAULT 'planned',
  r24 INTEGER DEFAULT 0, r1 INTEGER DEFAULT 0, confirmed INTEGER DEFAULT 0,
  absent INTEGER DEFAULT 0, extra INTEGER DEFAULT 0,
  dur INTEGER,
  pair INTEGER, cant INTEGER DEFAULT 0,
  UNIQUE(student_id, origin_ts));
CREATE INDEX IF NOT EXISTS lessons_tutor ON lessons(tutor_id, start_ts);
CREATE INDEX IF NOT EXISTS lessons_pair ON lessons(pair, start_ts);
CREATE TABLE IF NOT EXISTS moves(
  id INTEGER PRIMARY KEY AUTOINCREMENT, lesson_id INTEGER NOT NULL, new_ts INTEGER NOT NULL,
  by TEXT NOT NULL, status TEXT DEFAULT 'pending', created INTEGER, agreed TEXT DEFAULT '');
-- tutors.form: 'f' = «репетиторка», 'm' = «репетитор», NULL = not chosen yet (texts stay neutral). Production: ALTER TABLE tutors ADD COLUMN form TEXT;
-- students.note: a private remark of the tutor, never shown to the student (added by ALTER on production)
-- tutors.hours: JSON {"1":[540,1260],...,"7":null}, minutes from midnight per weekday, null = day off; NULL = work_start..work_end every day
-- students.dur: the student's lesson length in minutes, NULL = tutors.dur; students.icon: one emoji from a fixed set
-- lessons.dur: the length of this lesson, fixed when it is created; lessons.status: planned, done, noshow (charged, student did not come), cancelled
-- (hours, dur, icon added by ALTER on production)
-- students.pair: the partner's student id (both rows point at each other), NULL = no pair; students.pair_mode: 'each' (own balance and price)
--   or 'shared' (one account: the balance and price of the member with the smaller id); students.bday: 'MM-DD' or 'YYYY-MM-DD', tutor-only
-- lessons.pair: the pair key (smaller student id) on both rows of one pair lesson; the two rows share start_ts. lessons.cant: this member said «не зможу»
-- moves.agreed: comma list of student ids whose family already said yes to a tutor's move of a pair lesson
-- (pair, pair_mode, bday, lessons.pair, cant, agreed, offers added by ALTER/CREATE on production)
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);

-- A free window the tutor offered to families. status: open, claimed (someone tapped, waits for the tutor), taken, closed.
-- kind: 'extra', 'move' or 'book'; sid and dur belong to the claimer; move_id links a 'move' claim to its row in moves.
-- 'book': a student without a weekly time (no rows in regular) asks for a lesson at ts; 'claimed' holds the hour until the tutor answers,
-- 'taken' after «Так» (the lesson is then a one-off, extra = 1), 'closed' after «Ні», a cancel, a day away or expiry.
-- kv 'away:<tutor>:<minute of day start>' = day start ms: days the tutor said «мене не буде», so nobody books them.
CREATE TABLE IF NOT EXISTS offers(
  id INTEGER PRIMARY KEY AUTOINCREMENT, tutor_id INTEGER NOT NULL, ts INTEGER NOT NULL, gap INTEGER NOT NULL,
  status TEXT DEFAULT 'open', sid INTEGER, kind TEXT, dur INTEGER, move_id INTEGER, created INTEGER);
CREATE INDEX IF NOT EXISTS offers_tutor ON offers(tutor_id, status, ts);

-- payments.kind: NULL for a payment, 'fix' for a correction by the tutor (плюс, мінус, баланс). Production: ALTER TABLE payments ADD COLUMN kind TEXT;
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, n INTEGER NOT NULL, ts INTEGER NOT NULL, kind TEXT);
CREATE INDEX IF NOT EXISTS payments_student ON payments(student_id, ts);
-- Speeds up «has a weekly time?» checks for students without one. Optional, the code works without it.
CREATE INDEX IF NOT EXISTS regular_student ON regular(student_id);
