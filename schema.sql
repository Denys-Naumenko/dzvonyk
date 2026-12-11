CREATE TABLE IF NOT EXISTS tutors(
  id INTEGER PRIMARY KEY, name TEXT,
  work_start INTEGER DEFAULT 540, work_end INTEGER DEFAULT 1260,
  dur INTEGER DEFAULT 60, deadline_h INTEGER DEFAULT 12,
  remind_day INTEGER DEFAULT 1, last_digest TEXT,
  hours TEXT);
CREATE TABLE IF NOT EXISTS students(
  id INTEGER PRIMARY KEY AUTOINCREMENT, tutor_id INTEGER NOT NULL, name TEXT NOT NULL,
  price INTEGER DEFAULT 0, code TEXT UNIQUE, balance INTEGER DEFAULT 0, active INTEGER DEFAULT 1,
  note TEXT DEFAULT '',
  dur INTEGER,
  icon TEXT DEFAULT ''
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
  UNIQUE(student_id, origin_ts));
CREATE INDEX IF NOT EXISTS lessons_tutor ON lessons(tutor_id, start_ts);
CREATE TABLE IF NOT EXISTS moves(
  id INTEGER PRIMARY KEY AUTOINCREMENT, lesson_id INTEGER NOT NULL, new_ts INTEGER NOT NULL,
  by TEXT NOT NULL, status TEXT DEFAULT 'pending', created INTEGER);
-- students.note: a private remark of the tutor, never shown to the student (added by ALTER on production)
-- tutors.hours: JSON {"1":[540,1260],...,"7":null}, minutes from midnight per weekday, null = day off; NULL = work_start..work_end every day
-- students.dur: the student's lesson length in minutes, NULL = tutors.dur; students.icon: one emoji from a fixed set
-- lessons.dur: the length of this lesson, fixed when it is created; lessons.status: planned, done, noshow (charged, student did not come), cancelled
-- (hours, dur, icon added by ALTER on production)
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);

CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, n INTEGER NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS payments_student ON payments(student_id, ts);
