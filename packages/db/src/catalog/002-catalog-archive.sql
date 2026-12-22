ALTER TABLE catalog_product ADD COLUMN archived_at INTEGER CHECK (
  archived_at IS NULL OR (typeof(archived_at) = 'integer' AND archived_at >= 0)
);

ALTER TABLE catalog_variant ADD COLUMN archived_at INTEGER CHECK (
  archived_at IS NULL OR (typeof(archived_at) = 'integer' AND archived_at >= 0)
);

ALTER TABLE catalog_presentation ADD COLUMN archived_at INTEGER CHECK (
  archived_at IS NULL OR (typeof(archived_at) = 'integer' AND archived_at >= 0)
);
