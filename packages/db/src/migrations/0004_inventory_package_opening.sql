CREATE TABLE `inventory_package_opening` (
	`id` text PRIMARY KEY NOT NULL,
	`source_movement_id` text NOT NULL,
	`target_movement_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`source_movement_id`) REFERENCES `inventory_stock_movement`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`target_movement_id`) REFERENCES `inventory_stock_movement`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "inventory_package_opening_id_check" CHECK(length(trim("inventory_package_opening"."id")) > 0),
	CONSTRAINT "inventory_package_opening_source_check" CHECK(length(trim("inventory_package_opening"."source_movement_id")) > 0),
	CONSTRAINT "inventory_package_opening_target_check" CHECK(length(trim("inventory_package_opening"."target_movement_id")) > 0),
	CONSTRAINT "inventory_package_opening_distinct_check" CHECK("inventory_package_opening"."source_movement_id" <> "inventory_package_opening"."target_movement_id"),
	CONSTRAINT "inventory_package_opening_time_check" CHECK(typeof("inventory_package_opening"."created_at") = 'integer' and "inventory_package_opening"."created_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inventory_package_opening_source_movement_id_unique` ON `inventory_package_opening` (`source_movement_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `inventory_package_opening_target_movement_id_unique` ON `inventory_package_opening` (`target_movement_id`);