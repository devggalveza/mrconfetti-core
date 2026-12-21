CREATE TABLE IF NOT EXISTS inventory_stock_movement (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  presentation_id TEXT NOT NULL REFERENCES catalog_presentation(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  kind TEXT NOT NULL CHECK (kind IN ('receipt', 'adjustment', 'reservation', 'reservation_release')),
  direction TEXT CHECK (
    (kind = 'adjustment' AND direction IS NOT NULL AND direction IN ('increase', 'decrease'))
    OR (kind <> 'adjustment' AND direction IS NULL)
  ),
  quantity INTEGER NOT NULL CHECK (
    typeof(quantity) = 'integer' AND quantity > 0 AND quantity <= 9007199254740991
  ),
  reason TEXT CHECK (
    reason IS NULL OR (typeof(reason) = 'text' AND length(trim(reason)) > 0 AND reason = trim(reason))
  ),
  actor_id TEXT CHECK (
    actor_id IS NULL OR (typeof(actor_id) = 'text' AND length(trim(actor_id)) > 0 AND actor_id = trim(actor_id))
  ),
  created_at INTEGER NOT NULL CHECK (typeof(created_at) = 'integer' AND created_at >= 0),
  CHECK (kind <> 'adjustment' OR reason IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS inventory_stock_movement_presentation_idx
  ON inventory_stock_movement(presentation_id);
