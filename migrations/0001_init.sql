-- The home page's content: categories, services and news, with who may see
-- each. Text fields hold LocalizedText as JSON (a string, or an object keyed
-- by locale). audience holds {"roles": [...], "groups": [...]} as JSON and is
-- set only when visibility is 'restricted'.

CREATE TABLE categories (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  position   INTEGER NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'public'
             CHECK (visibility IN ('public', 'signed_in', 'restricted')),
  audience   TEXT
);

CREATE TABLE services (
  id          INTEGER PRIMARY KEY,
  url         TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  note        TEXT,
  icon        TEXT,
  beta        INTEGER NOT NULL DEFAULT 0,
  category_id TEXT REFERENCES categories(id),
  position    INTEGER NOT NULL,
  visibility  TEXT NOT NULL DEFAULT 'public'
              CHECK (visibility IN ('public', 'signed_in', 'restricted')),
  audience    TEXT
);

-- The services and categories are edited as one document with one version
-- (its ETag). write_id marks the write that last bumped it, so the other
-- statements of the same batch can tell whether that bump was theirs.
CREATE TABLE services_version (
  id       INTEGER PRIMARY KEY CHECK (id = 1),
  version  INTEGER NOT NULL,
  write_id TEXT
);
INSERT INTO services_version (id, version) VALUES (1, 1);

CREATE TABLE news (
  id         INTEGER PRIMARY KEY,
  text       TEXT NOT NULL,
  date       TEXT NOT NULL,
  url        TEXT,
  visibility TEXT NOT NULL DEFAULT 'public'
             CHECK (visibility IN ('public', 'signed_in', 'restricted')),
  audience   TEXT,
  version    INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX news_by_date ON news (date DESC, id DESC);

-- Field names as the team standard names them for audit records.
CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY,
  actor      TEXT NOT NULL,
  action     TEXT NOT NULL,
  objectType TEXT NOT NULL,
  objectId   TEXT,
  at         TEXT NOT NULL,
  changes    TEXT NOT NULL
);
