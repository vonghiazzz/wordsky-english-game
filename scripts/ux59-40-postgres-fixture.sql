-- UX59.40: disposable PostgreSQL-only fixture for GET /api/topics.
-- Apply ONLY to the dedicated wordsky_ux59_40 database on 127.0.0.1.
-- Deliberately no users, passwords, SRS records or production data.
CREATE TABLE ws_topics (
  id integer PRIMARY KEY,
  title text NOT NULL UNIQUE,
  enabled boolean NOT NULL DEFAULT true
);
CREATE TABLE ws_words (
  id integer PRIMARY KEY,
  topic_id integer NOT NULL REFERENCES ws_topics(id),
  english text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  learning_only boolean NOT NULL DEFAULT false,
  cefr_level text NOT NULL,
  cefr_review_status text NOT NULL DEFAULT 'APPROVED'
);
CREATE INDEX ws_words_topic_idx ON ws_words(topic_id) WHERE enabled=true;
INSERT INTO ws_topics(id,title)
SELECT n,'UX59.40 QA Topic '||n FROM generate_series(1,4) AS n;
INSERT INTO ws_words(id,topic_id,english,enabled,learning_only,cefr_level,cefr_review_status)
SELECT n, 1+(n-1)%4, 'qa-word-'||n, true, false,
  (ARRAY['A1','A2','B1','C1'])[1+(n-1)%4], 'APPROVED'
FROM generate_series(1,800) AS n;
