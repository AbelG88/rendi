CREATE TABLE IF NOT EXISTS tenants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  unit TEXT,
  username TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  period TEXT NOT NULL,
  concept TEXT NOT NULL,
  amount REAL,
  r2_key TEXT NOT NULL,
  filename TEXT,
  note TEXT,
  uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(tenant_id, period, concept)
);
