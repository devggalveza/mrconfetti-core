CREATE TABLE IF NOT EXISTS customer (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  type TEXT NOT NULL CHECK (type IN ('individual', 'business')),
  name TEXT NOT NULL CHECK (
    typeof(name) = 'text' AND length(trim(name)) > 0 AND name = trim(name) AND length(name) <= 200
  ),
  phone TEXT CHECK (
    phone IS NULL OR (typeof(phone) = 'text' AND length(trim(phone)) > 0 AND phone = trim(phone) AND length(phone) <= 40)
  ),
  tax_id_type TEXT NOT NULL CHECK (tax_id_type IN ('nit', 'consumidor_final')),
  tax_id TEXT CHECK (
    (tax_id_type = 'nit' AND tax_id IS NOT NULL AND typeof(tax_id) = 'text'
      AND length(trim(tax_id)) > 0 AND tax_id = trim(tax_id) AND length(tax_id) <= 30)
    OR (tax_id_type = 'consumidor_final' AND tax_id IS NULL)
  ),
  archived_at INTEGER CHECK (
    archived_at IS NULL OR (typeof(archived_at) = 'integer' AND archived_at >= created_at AND archived_at <= updated_at)
  ),
  created_at INTEGER NOT NULL CHECK (typeof(created_at) = 'integer' AND created_at >= 0),
  updated_at INTEGER NOT NULL CHECK (typeof(updated_at) = 'integer' AND updated_at >= created_at)
);

CREATE TABLE IF NOT EXISTS customer_delivery_address (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  customer_id TEXT NOT NULL REFERENCES customer(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  address_line TEXT NOT NULL CHECK (
    typeof(address_line) = 'text' AND length(trim(address_line)) > 0 AND address_line = trim(address_line) AND length(address_line) <= 300
  ),
  municipio TEXT CHECK (
    municipio IS NULL OR (typeof(municipio) = 'text' AND length(trim(municipio)) > 0 AND municipio = trim(municipio) AND length(municipio) <= 100)
  ),
  departamento TEXT CHECK (
    departamento IS NULL OR (typeof(departamento) = 'text' AND length(trim(departamento)) > 0 AND departamento = trim(departamento) AND length(departamento) <= 100)
  ),
  reference TEXT CHECK (
    reference IS NULL OR (typeof(reference) = 'text' AND length(trim(reference)) > 0 AND reference = trim(reference) AND length(reference) <= 300)
  ),
  archived_at INTEGER CHECK (
    archived_at IS NULL OR (typeof(archived_at) = 'integer' AND archived_at >= created_at AND archived_at <= updated_at)
  ),
  created_at INTEGER NOT NULL CHECK (typeof(created_at) = 'integer' AND created_at >= 0),
  updated_at INTEGER NOT NULL CHECK (typeof(updated_at) = 'integer' AND updated_at >= created_at)
);

CREATE INDEX IF NOT EXISTS customer_delivery_address_customer_idx
  ON customer_delivery_address(customer_id);
