CREATE TABLE `order_settings` (
	`singleton` integer PRIMARY KEY NOT NULL,
	`expiry_hours` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "order_settings_singleton_check" CHECK("order_settings"."singleton" = 1),
	CONSTRAINT "order_settings_expiry_hours_check" CHECK(typeof("order_settings"."expiry_hours") = 'integer' and "order_settings"."expiry_hours" >= 1 and "order_settings"."expiry_hours" <= 720),
	CONSTRAINT "order_settings_time_check" CHECK(typeof("order_settings"."updated_at") = 'integer' and "order_settings"."updated_at" >= 0)
);
--> statement-breakpoint
CREATE TABLE `sales_order` (
	`id` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`customer_id` text,
	`customer_address_id` text,
	`customer_name` text NOT NULL,
	`customer_phone` text,
	`customer_tax_id_type` text NOT NULL,
	`customer_tax_id` text,
	`address_line` text NOT NULL,
	`address_municipio` text,
	`address_departamento` text,
	`address_reference` text,
	`total_centavos` integer NOT NULL,
	`expires_at` integer,
	`remaining_ms` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customer`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`customer_address_id`) REFERENCES `customer_delivery_address`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "sales_order_id_check" CHECK(length(trim("sales_order"."id")) > 0),
	CONSTRAINT "sales_order_status_check" CHECK("sales_order"."status" in ('awaiting_payment', 'payment_review', 'confirmed', 'cancelled', 'expired')),
	CONSTRAINT "sales_order_customer_source_check" CHECK(("sales_order"."customer_id" is null) = ("sales_order"."customer_address_id" is null)),
	CONSTRAINT "sales_order_customer_name_check" CHECK(typeof("sales_order"."customer_name") = 'text' and length(trim("sales_order"."customer_name")) > 0 and "sales_order"."customer_name" = trim("sales_order"."customer_name") and length("sales_order"."customer_name") <= 200),
	CONSTRAINT "sales_order_customer_phone_check" CHECK("sales_order"."customer_phone" is null or (typeof("sales_order"."customer_phone") = 'text' and length(trim("sales_order"."customer_phone")) > 0 and "sales_order"."customer_phone" = trim("sales_order"."customer_phone") and length("sales_order"."customer_phone") <= 40)),
	CONSTRAINT "sales_order_customer_tax_id_type_check" CHECK("sales_order"."customer_tax_id_type" in ('nit', 'consumidor_final')),
	CONSTRAINT "sales_order_customer_tax_id_check" CHECK(("sales_order"."customer_tax_id_type" = 'nit' and "sales_order"."customer_tax_id" is not null and typeof("sales_order"."customer_tax_id") = 'text' and length(trim("sales_order"."customer_tax_id")) > 0 and "sales_order"."customer_tax_id" = trim("sales_order"."customer_tax_id") and length("sales_order"."customer_tax_id") <= 30)
        or ("sales_order"."customer_tax_id_type" = 'consumidor_final' and "sales_order"."customer_tax_id" is null)),
	CONSTRAINT "sales_order_address_line_check" CHECK(typeof("sales_order"."address_line") = 'text' and length(trim("sales_order"."address_line")) > 0 and "sales_order"."address_line" = trim("sales_order"."address_line") and length("sales_order"."address_line") <= 300),
	CONSTRAINT "sales_order_address_municipio_check" CHECK("sales_order"."address_municipio" is null or (typeof("sales_order"."address_municipio") = 'text' and length(trim("sales_order"."address_municipio")) > 0 and "sales_order"."address_municipio" = trim("sales_order"."address_municipio") and length("sales_order"."address_municipio") <= 100)),
	CONSTRAINT "sales_order_address_departamento_check" CHECK("sales_order"."address_departamento" is null or (typeof("sales_order"."address_departamento") = 'text' and length(trim("sales_order"."address_departamento")) > 0 and "sales_order"."address_departamento" = trim("sales_order"."address_departamento") and length("sales_order"."address_departamento") <= 100)),
	CONSTRAINT "sales_order_address_reference_check" CHECK("sales_order"."address_reference" is null or (typeof("sales_order"."address_reference") = 'text' and length(trim("sales_order"."address_reference")) > 0 and "sales_order"."address_reference" = trim("sales_order"."address_reference") and length("sales_order"."address_reference") <= 300)),
	CONSTRAINT "sales_order_total_check" CHECK(typeof("sales_order"."total_centavos") = 'integer' and "sales_order"."total_centavos" >= 0 and "sales_order"."total_centavos" <= 9007199254740991),
	CONSTRAINT "sales_order_state_expiry_check" CHECK(("sales_order"."status" = 'awaiting_payment' and "sales_order"."expires_at" is not null and typeof("sales_order"."expires_at") = 'integer' and "sales_order"."expires_at" >= 0 and "sales_order"."expires_at" > "sales_order"."created_at" and "sales_order"."remaining_ms" is null)
        or ("sales_order"."status" = 'payment_review' and "sales_order"."expires_at" is null and "sales_order"."remaining_ms" is not null and typeof("sales_order"."remaining_ms") = 'integer' and "sales_order"."remaining_ms" > 0 and "sales_order"."remaining_ms" <= 9007199254740991)
        or ("sales_order"."status" in ('confirmed', 'cancelled', 'expired') and "sales_order"."expires_at" is null and "sales_order"."remaining_ms" is null)),
	CONSTRAINT "sales_order_times_check" CHECK(typeof("sales_order"."created_at") = 'integer' and "sales_order"."created_at" >= 0 and typeof("sales_order"."updated_at") = 'integer' and "sales_order"."updated_at" >= "sales_order"."created_at")
);
--> statement-breakpoint
CREATE INDEX `sales_order_created_idx` ON `sales_order` (`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `sales_order_status_created_idx` ON `sales_order` (`status`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `sales_order_event` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`position` integer NOT NULL,
	`from_status` text,
	`to_status` text NOT NULL,
	`actor_id` text,
	`reason` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `sales_order`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "sales_order_event_id_check" CHECK(length(trim("sales_order_event"."id")) > 0),
	CONSTRAINT "sales_order_event_position_check" CHECK(typeof("sales_order_event"."position") = 'integer' and "sales_order_event"."position" > 0 and "sales_order_event"."position" <= 9007199254740991),
	CONSTRAINT "sales_order_event_from_status_check" CHECK("sales_order_event"."from_status" is null or "sales_order_event"."from_status" in ('awaiting_payment', 'payment_review', 'confirmed', 'cancelled', 'expired')),
	CONSTRAINT "sales_order_event_to_status_check" CHECK("sales_order_event"."to_status" in ('awaiting_payment', 'payment_review', 'confirmed', 'cancelled', 'expired')),
	CONSTRAINT "sales_order_event_transition_check" CHECK("sales_order_event"."from_status" is null or "sales_order_event"."from_status" <> "sales_order_event"."to_status"),
	CONSTRAINT "sales_order_event_actor_check" CHECK("sales_order_event"."actor_id" is null or (typeof("sales_order_event"."actor_id") = 'text' and length(trim("sales_order_event"."actor_id")) > 0 and "sales_order_event"."actor_id" = trim("sales_order_event"."actor_id"))),
	CONSTRAINT "sales_order_event_reason_check" CHECK("sales_order_event"."reason" is null or (typeof("sales_order_event"."reason") = 'text' and length(trim("sales_order_event"."reason")) > 0 and "sales_order_event"."reason" = trim("sales_order_event"."reason"))),
	CONSTRAINT "sales_order_event_time_check" CHECK(typeof("sales_order_event"."created_at") = 'integer' and "sales_order_event"."created_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sales_order_event_order_position_idx` ON `sales_order_event` (`order_id`,`position`);--> statement-breakpoint
CREATE TABLE `sales_order_idempotency` (
	`idempotency_key` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `sales_order`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "sales_order_idempotency_key_check" CHECK(typeof("sales_order_idempotency"."idempotency_key") = 'text'
        and length("sales_order_idempotency"."idempotency_key") = 36
        and "sales_order_idempotency"."idempotency_key" = lower("sales_order_idempotency"."idempotency_key")
        and substr("sales_order_idempotency"."idempotency_key", 9, 1) = '-'
        and substr("sales_order_idempotency"."idempotency_key", 14, 1) = '-'
        and substr("sales_order_idempotency"."idempotency_key", 19, 1) = '-'
        and substr("sales_order_idempotency"."idempotency_key", 24, 1) = '-'
        and length(replace("sales_order_idempotency"."idempotency_key", '-', '')) = 32
        and replace("sales_order_idempotency"."idempotency_key", '-', '') not glob '*[^0-9a-f]*'),
	CONSTRAINT "sales_order_idempotency_order_check" CHECK(length(trim("sales_order_idempotency"."order_id")) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sales_order_idempotency_order_id_unique` ON `sales_order_idempotency` (`order_id`);--> statement-breakpoint
CREATE TABLE `sales_order_line` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`presentation_id` text NOT NULL,
	`position` integer NOT NULL,
	`quantity` integer NOT NULL,
	`unit_price_centavos` integer NOT NULL,
	`line_total_centavos` integer NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `sales_order`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`presentation_id`) REFERENCES `catalog_presentation`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "sales_order_line_id_check" CHECK(length(trim("sales_order_line"."id")) > 0),
	CONSTRAINT "sales_order_line_position_check" CHECK(typeof("sales_order_line"."position") = 'integer' and "sales_order_line"."position" > 0),
	CONSTRAINT "sales_order_line_quantity_check" CHECK(typeof("sales_order_line"."quantity") = 'integer' and "sales_order_line"."quantity" > 0 and "sales_order_line"."quantity" <= 9007199254740991),
	CONSTRAINT "sales_order_line_prices_check" CHECK(typeof("sales_order_line"."unit_price_centavos") = 'integer' and "sales_order_line"."unit_price_centavos" >= 0 and "sales_order_line"."unit_price_centavos" <= 9007199254740991
        and typeof("sales_order_line"."line_total_centavos") = 'integer' and "sales_order_line"."line_total_centavos" >= 0 and "sales_order_line"."line_total_centavos" <= 9007199254740991)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sales_order_line_order_presentation_idx` ON `sales_order_line` (`order_id`,`presentation_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `sales_order_line_order_position_idx` ON `sales_order_line` (`order_id`,`position`);--> statement-breakpoint
ALTER TABLE `inventory_stock_movement` ADD `order_id` text REFERENCES sales_order(id);--> statement-breakpoint
CREATE INDEX `inventory_stock_movement_order_idx` ON `inventory_stock_movement` (`order_id`);