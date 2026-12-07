CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  name TEXT NOT NULL,
  message TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  published_at TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'discarded'))
);

CREATE INDEX comments_status_submitted ON comments (status, submitted_at);
CREATE INDEX comments_public ON comments (slug, published_at, id) WHERE status = 'approved';
