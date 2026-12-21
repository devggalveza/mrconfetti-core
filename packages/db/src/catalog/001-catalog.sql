CREATE TABLE IF NOT EXISTS catalog_product (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  created_at INTEGER NOT NULL CHECK (typeof(created_at) = 'integer' AND created_at >= 0),
  updated_at INTEGER NOT NULL CHECK (typeof(updated_at) = 'integer' AND updated_at >= created_at)
);

CREATE TABLE IF NOT EXISTS catalog_variant (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  product_id TEXT NOT NULL REFERENCES catalog_product(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  size TEXT CHECK (size IS NULL OR (typeof(size) = 'text' AND length(trim(size)) > 0 AND size = trim(size))),
  color TEXT CHECK (color IS NULL OR (typeof(color) = 'text' AND length(trim(color)) > 0 AND color = trim(color))),
  design TEXT CHECK (design IS NULL OR (typeof(design) = 'text' AND length(trim(design)) > 0 AND design = trim(design))),
  material TEXT CHECK (material IS NULL OR (typeof(material) = 'text' AND length(trim(material)) > 0 AND material = trim(material))),
  created_at INTEGER NOT NULL CHECK (typeof(created_at) = 'integer' AND created_at >= 0),
  updated_at INTEGER NOT NULL CHECK (typeof(updated_at) = 'integer' AND updated_at >= created_at)
);

CREATE TABLE IF NOT EXISTS catalog_presentation (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  variant_id TEXT NOT NULL REFERENCES catalog_variant(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  packaging_type TEXT NOT NULL CHECK (packaging_type IN ('closed_packaging', 'loose_units')),
  units_per_presentation INTEGER NOT NULL CHECK (
    typeof(units_per_presentation) = 'integer' AND units_per_presentation > 0
    AND units_per_presentation <= 9007199254740991
  ),
  sold_only_complete INTEGER NOT NULL DEFAULT 0 CHECK (sold_only_complete IN (0, 1)),
  selling_price_centavos INTEGER CHECK (
    selling_price_centavos IS NULL OR (typeof(selling_price_centavos) = 'integer'
      AND selling_price_centavos >= 0 AND selling_price_centavos <= 9007199254740991)
  ),
  cost_centavos INTEGER CHECK (
    cost_centavos IS NULL OR (typeof(cost_centavos) = 'integer'
      AND cost_centavos >= 0 AND cost_centavos <= 9007199254740991)
  ),
  created_at INTEGER NOT NULL CHECK (typeof(created_at) = 'integer' AND created_at >= 0),
  updated_at INTEGER NOT NULL CHECK (typeof(updated_at) = 'integer' AND updated_at >= created_at)
);

CREATE INDEX IF NOT EXISTS catalog_variant_product_idx
  ON catalog_variant(product_id);

CREATE UNIQUE INDEX IF NOT EXISTS catalog_variant_combination_idx
  ON catalog_variant(
    product_id,
    COALESCE(size, ''),
    COALESCE(color, ''),
    COALESCE(design, ''),
    COALESCE(material, '')
  );

CREATE INDEX IF NOT EXISTS catalog_presentation_variant_idx
  ON catalog_presentation(variant_id);

CREATE UNIQUE INDEX IF NOT EXISTS catalog_presentation_combination_idx
  ON catalog_presentation(variant_id, packaging_type, units_per_presentation, sold_only_complete);
