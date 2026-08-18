CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK(type IN ('diary','post','event','memory','wish')),
  author TEXT NOT NULL CHECK(author IN ('wangwang','xiaoxiao')),
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  event_date TEXT,
  photo_key TEXT,
  completed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS entries_type_created_idx ON entries(type, created_at DESC);
CREATE INDEX IF NOT EXISTS entries_event_date_idx ON entries(event_date);

CREATE TABLE IF NOT EXISTS moods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL CHECK(role IN ('wangwang','xiaoxiao')),
  mood TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  need TEXT NOT NULL DEFAULT '',
  mood_date TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(role, mood_date)
);

CREATE TABLE IF NOT EXISTS interactions (
  id TEXT PRIMARY KEY,
  sender TEXT NOT NULL CHECK(sender IN ('wangwang','xiaoxiao')),
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS interactions_created_idx ON interactions(created_at DESC);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK(role IN ('wangwang','xiaoxiao')),
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);
