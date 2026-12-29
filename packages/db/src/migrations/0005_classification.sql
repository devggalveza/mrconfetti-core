CREATE TABLE `catalog_category` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL,
	`parent_id` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived_at` integer,
	FOREIGN KEY (`parent_id`) REFERENCES `catalog_category`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "catalog_category_id_check" CHECK(length(trim("catalog_category"."id")) > 0),
	CONSTRAINT "catalog_category_name_check" CHECK(typeof("catalog_category"."name") = 'text' and length(trim("catalog_category"."name")) > 0 and "catalog_category"."name" = trim("catalog_category"."name")),
	CONSTRAINT "catalog_category_normalized_name_check" CHECK(typeof("catalog_category"."normalized_name") = 'text' and length(trim("catalog_category"."normalized_name")) > 0 and "catalog_category"."normalized_name" = trim("catalog_category"."normalized_name") and "catalog_category"."normalized_name" = lower("catalog_category"."normalized_name")),
	CONSTRAINT "catalog_category_parent_check" CHECK("catalog_category"."parent_id" is null or ("catalog_category"."parent_id" <> "catalog_category"."id" and typeof("catalog_category"."parent_id") = 'text' and length(trim("catalog_category"."parent_id")) > 0)),
	CONSTRAINT "catalog_category_sort_order_check" CHECK(typeof("catalog_category"."sort_order") = 'integer' and "catalog_category"."sort_order" >= 0 and "catalog_category"."sort_order" <= 9007199254740991),
	CONSTRAINT "catalog_category_archived_check" CHECK("catalog_category"."archived_at" is null or (typeof("catalog_category"."archived_at") = 'integer' and "catalog_category"."archived_at" >= 0)),
	CONSTRAINT "catalog_category_times_check" CHECK(typeof("catalog_category"."created_at") = 'integer' and "catalog_category"."created_at" >= 0 and typeof("catalog_category"."updated_at") = 'integer' and "catalog_category"."updated_at" >= "catalog_category"."created_at")
);
--> statement-breakpoint
CREATE INDEX `catalog_category_parent_idx` ON `catalog_category` (`parent_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_category_root_name_idx` ON `catalog_category` (`normalized_name`) WHERE "catalog_category"."parent_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_category_sibling_name_idx` ON `catalog_category` (`parent_id`,`normalized_name`) WHERE "catalog_category"."parent_id" is not null;--> statement-breakpoint
CREATE TABLE `catalog_product_tag` (
	`product_id` text NOT NULL,
	`tag_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`product_id`, `tag_id`),
	FOREIGN KEY (`product_id`) REFERENCES `catalog_product`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`tag_id`) REFERENCES `catalog_tag`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "catalog_product_tag_times_check" CHECK(typeof("catalog_product_tag"."created_at") = 'integer' and "catalog_product_tag"."created_at" >= 0 and typeof("catalog_product_tag"."updated_at") = 'integer' and "catalog_product_tag"."updated_at" >= "catalog_product_tag"."created_at")
);
--> statement-breakpoint
CREATE INDEX `catalog_product_tag_tag_idx` ON `catalog_product_tag` (`tag_id`);--> statement-breakpoint
CREATE TABLE `catalog_tag` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived_at` integer,
	CONSTRAINT "catalog_tag_id_check" CHECK(length(trim("catalog_tag"."id")) > 0),
	CONSTRAINT "catalog_tag_name_check" CHECK(typeof("catalog_tag"."name") = 'text' and length(trim("catalog_tag"."name")) > 0 and "catalog_tag"."name" = trim("catalog_tag"."name")),
	CONSTRAINT "catalog_tag_normalized_name_check" CHECK(typeof("catalog_tag"."normalized_name") = 'text' and length(trim("catalog_tag"."normalized_name")) > 0 and "catalog_tag"."normalized_name" = trim("catalog_tag"."normalized_name") and "catalog_tag"."normalized_name" = lower("catalog_tag"."normalized_name")),
	CONSTRAINT "catalog_tag_archived_check" CHECK("catalog_tag"."archived_at" is null or (typeof("catalog_tag"."archived_at") = 'integer' and "catalog_tag"."archived_at" >= 0)),
	CONSTRAINT "catalog_tag_times_check" CHECK(typeof("catalog_tag"."created_at") = 'integer' and "catalog_tag"."created_at" >= 0 and typeof("catalog_tag"."updated_at") = 'integer' and "catalog_tag"."updated_at" >= "catalog_tag"."created_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_tag_normalized_name_idx` ON `catalog_tag` (`normalized_name`);--> statement-breakpoint
ALTER TABLE `catalog_product` ADD `category_id` text CONSTRAINT "catalog_product_category_check" CHECK("category_id" is null or (typeof("category_id") = 'text' and length(trim("category_id")) > 0)) REFERENCES `catalog_category`(`id`) ON UPDATE restrict ON DELETE restrict;--> statement-breakpoint
CREATE INDEX `catalog_product_category_idx` ON `catalog_product` (`category_id`);