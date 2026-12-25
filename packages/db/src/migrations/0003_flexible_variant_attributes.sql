PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE `catalog_variant_attribute` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL,
	`position` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `catalog_product`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "catalog_variant_attribute_id_check" CHECK(length(trim("catalog_variant_attribute"."id")) > 0),
	CONSTRAINT "catalog_variant_attribute_name_check" CHECK(typeof("catalog_variant_attribute"."name") = 'text' and length(trim("catalog_variant_attribute"."name")) > 0 and "catalog_variant_attribute"."name" = trim("catalog_variant_attribute"."name")),
	CONSTRAINT "catalog_variant_attribute_normalized_name_check" CHECK(typeof("catalog_variant_attribute"."normalized_name") = 'text' and length(trim("catalog_variant_attribute"."normalized_name")) > 0 and "catalog_variant_attribute"."normalized_name" = trim("catalog_variant_attribute"."normalized_name") and "catalog_variant_attribute"."normalized_name" = lower("catalog_variant_attribute"."normalized_name")),
	CONSTRAINT "catalog_variant_attribute_position_check" CHECK(typeof("catalog_variant_attribute"."position") = 'integer' and "catalog_variant_attribute"."position" >= 0 and "catalog_variant_attribute"."position" <= 9007199254740991),
	CONSTRAINT "catalog_variant_attribute_times_check" CHECK(typeof("catalog_variant_attribute"."created_at") = 'integer' and "catalog_variant_attribute"."created_at" >= 0 and typeof("catalog_variant_attribute"."updated_at") = 'integer' and "catalog_variant_attribute"."updated_at" >= "catalog_variant_attribute"."created_at")
);
--> statement-breakpoint
CREATE INDEX `catalog_variant_attribute_product_idx` ON `catalog_variant_attribute` (`product_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_variant_attribute_product_name_idx` ON `catalog_variant_attribute` (`product_id`,`normalized_name`);
--> statement-breakpoint
CREATE TABLE `catalog_variant_attribute_value` (
	`variant_id` text NOT NULL,
	`attribute_id` text NOT NULL,
	`value` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`variant_id`, `attribute_id`),
	FOREIGN KEY (`variant_id`) REFERENCES `catalog_variant`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`attribute_id`) REFERENCES `catalog_variant_attribute`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "catalog_variant_attribute_value_value_check" CHECK(typeof("catalog_variant_attribute_value"."value") = 'text' and length(trim("catalog_variant_attribute_value"."value")) > 0 and "catalog_variant_attribute_value"."value" = trim("catalog_variant_attribute_value"."value")),
	CONSTRAINT "catalog_variant_attribute_value_times_check" CHECK(typeof("catalog_variant_attribute_value"."created_at") = 'integer' and "catalog_variant_attribute_value"."created_at" >= 0 and typeof("catalog_variant_attribute_value"."updated_at") = 'integer' and "catalog_variant_attribute_value"."updated_at" >= "catalog_variant_attribute_value"."created_at")
);
--> statement-breakpoint
CREATE INDEX `catalog_variant_attribute_value_attribute_idx` ON `catalog_variant_attribute_value` (`attribute_id`);
--> statement-breakpoint
CREATE TEMP TABLE `catalog_variant_attribute_seed` AS
SELECT
	p.id AS product_id,
	d.position AS position,
	d.name AS name,
	d.normalized_name AS normalized_name,
	lower(hex(randomblob(16))) AS hex_id,
	p.created_at AS created_at,
	p.updated_at AS updated_at
FROM `catalog_product` p
CROSS JOIN (
	SELECT 0 AS position, 'Talla' AS name, 'talla' AS normalized_name
	UNION ALL SELECT 1, 'Color', 'color'
	UNION ALL SELECT 2, 'Diseño', 'diseno'
	UNION ALL SELECT 3, 'Material', 'material'
) d;
--> statement-breakpoint
INSERT INTO `catalog_variant_attribute` (`id`, `product_id`, `name`, `normalized_name`, `position`, `created_at`, `updated_at`)
SELECT
	lower(
		substr(hex_id, 1, 8) || '-' ||
		substr(hex_id, 9, 4) || '-4' ||
		substr(hex_id, 14, 3) || '-8' ||
		substr(hex_id, 18, 3) || '-' ||
		substr(hex_id, 21, 12)
	),
	product_id,
	name,
	normalized_name,
	position,
	created_at,
	updated_at
FROM `catalog_variant_attribute_seed`;
--> statement-breakpoint
INSERT INTO `catalog_variant_attribute_value` (`variant_id`, `attribute_id`, `value`, `created_at`, `updated_at`)
SELECT v.`id`, a.`id`, v.`size`, v.`created_at`, v.`updated_at`
FROM `catalog_variant` v
INNER JOIN `catalog_variant_attribute` a
	ON a.`product_id` = v.`product_id` AND a.`position` = 0
WHERE v.`size` IS NOT NULL;
--> statement-breakpoint
INSERT INTO `catalog_variant_attribute_value` (`variant_id`, `attribute_id`, `value`, `created_at`, `updated_at`)
SELECT v.`id`, a.`id`, v.`color`, v.`created_at`, v.`updated_at`
FROM `catalog_variant` v
INNER JOIN `catalog_variant_attribute` a
	ON a.`product_id` = v.`product_id` AND a.`position` = 1
WHERE v.`color` IS NOT NULL;
--> statement-breakpoint
INSERT INTO `catalog_variant_attribute_value` (`variant_id`, `attribute_id`, `value`, `created_at`, `updated_at`)
SELECT v.`id`, a.`id`, v.`design`, v.`created_at`, v.`updated_at`
FROM `catalog_variant` v
INNER JOIN `catalog_variant_attribute` a
	ON a.`product_id` = v.`product_id` AND a.`position` = 2
WHERE v.`design` IS NOT NULL;
--> statement-breakpoint
INSERT INTO `catalog_variant_attribute_value` (`variant_id`, `attribute_id`, `value`, `created_at`, `updated_at`)
SELECT v.`id`, a.`id`, v.`material`, v.`created_at`, v.`updated_at`
FROM `catalog_variant` v
INNER JOIN `catalog_variant_attribute` a
	ON a.`product_id` = v.`product_id` AND a.`position` = 3
WHERE v.`material` IS NOT NULL;
--> statement-breakpoint
CREATE TABLE `catalog_variant_new` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`combination_key` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived_at` integer,
	FOREIGN KEY (`product_id`) REFERENCES `catalog_product`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "catalog_variant_archived_check" CHECK("catalog_variant_new"."archived_at" is null or (typeof("catalog_variant_new"."archived_at") = 'integer' and "catalog_variant_new"."archived_at" >= 0)),
	CONSTRAINT "catalog_variant_id_check" CHECK(length(trim("catalog_variant_new"."id")) > 0),
	CONSTRAINT "catalog_variant_combination_key_check" CHECK(typeof("catalog_variant_new"."combination_key") = 'text' and json_valid("catalog_variant_new"."combination_key") and json_type("catalog_variant_new"."combination_key") = 'array'),
	CONSTRAINT "catalog_variant_times_check" CHECK(typeof("catalog_variant_new"."created_at") = 'integer' and "catalog_variant_new"."created_at" >= 0 and typeof("catalog_variant_new"."updated_at") = 'integer' and "catalog_variant_new"."updated_at" >= "catalog_variant_new"."created_at")
);
--> statement-breakpoint
INSERT INTO `catalog_variant_new` (`id`, `product_id`, `combination_key`, `created_at`, `updated_at`, `archived_at`)
SELECT
	v.`id`,
	v.`product_id`,
	coalesce((
		SELECT json_group_array(json_array(sorted.`attribute_id`, sorted.`value`))
		FROM (
			SELECT `attribute_id`, `value`
			FROM `catalog_variant_attribute_value`
			WHERE `variant_id` = v.`id`
			ORDER BY `attribute_id`
		) AS sorted
	), '[]'),
	v.`created_at`,
	v.`updated_at`,
	v.`archived_at`
FROM `catalog_variant` v;
--> statement-breakpoint
DROP TABLE `catalog_variant`;
--> statement-breakpoint
ALTER TABLE `catalog_variant_new` RENAME TO `catalog_variant`;
--> statement-breakpoint
CREATE INDEX `catalog_variant_product_idx` ON `catalog_variant` (`product_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_variant_combination_idx` ON `catalog_variant` (`product_id`,`combination_key`);
--> statement-breakpoint
DROP TABLE `catalog_variant_attribute_seed`;
--> statement-breakpoint
PRAGMA foreign_keys=ON;
