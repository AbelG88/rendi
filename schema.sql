CREATE TABLE IF NOT EXISTS tenants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  unit TEXT,
  username TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  email TEXT,
  phone TEXT,
  fee_pct REAL,      -- honorarios propios (NULL = % general)
  concepts TEXT      -- conceptos que le corresponden, separados por coma (NULL = todos)
);
CREATE TABLE IF NOT EXISTS receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  period TEXT NOT NULL,
  concept TEXT NOT NULL,
  amount REAL,
  r2_key TEXT NOT NULL,   -- clave en KV; '' = registrado sin archivo
  filename TEXT,
  note TEXT,
  source TEXT DEFAULT 'inquilino',
  uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(tenant_id, period, concept)
);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  period TEXT NOT NULL,
  concept TEXT NOT NULL,
  channel TEXT,
  sent_at TEXT DEFAULT CURRENT_TIMESTAMP
);
