CREATE TABLE IF NOT EXISTS inventory_movement_idempotency (
  idempotency_key TEXT PRIMARY KEY NOT NULL CHECK (
    typeof(idempotency_key) = 'text'
    AND length(idempotency_key) = 36
    AND idempotency_key = lower(idempotency_key)
    AND substr(idempotency_key, 9, 1) = '-'
    AND substr(idempotency_key, 14, 1) = '-'
    AND substr(idempotency_key, 19, 1) = '-'
    AND substr(idempotency_key, 24, 1) = '-'
    AND length(replace(idempotency_key, '-', '')) = 32
    AND replace(idempotency_key, '-', '') NOT GLOB '*[^0-9a-f]*'
  ),
  movement_id TEXT NOT NULL UNIQUE CHECK (length(trim(movement_id)) > 0)
    REFERENCES inventory_stock_movement(id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
