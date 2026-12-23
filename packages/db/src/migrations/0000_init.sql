CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);--> statement-breakpoint
CREATE TABLE `task` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`completed` integer DEFAULT false NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `task_user_id_idx` ON `task` (`user_id`);--> statement-breakpoint
CREATE TABLE `catalog_presentation` (
	`id` text PRIMARY KEY NOT NULL,
	`variant_id` text NOT NULL,
	`packaging_type` text NOT NULL,
	`units_per_presentation` integer NOT NULL,
	`sold_only_complete` integer DEFAULT 0 NOT NULL,
	`selling_price_centavos` integer,
	`cost_centavos` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived_at` integer,
	FOREIGN KEY (`variant_id`) REFERENCES `catalog_variant`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "catalog_presentation_archived_check" CHECK("catalog_presentation"."archived_at" is null or (typeof("catalog_presentation"."archived_at") = 'integer' and "catalog_presentation"."archived_at" >= 0)),
	CONSTRAINT "catalog_presentation_id_check" CHECK(length(trim("catalog_presentation"."id")) > 0),
	CONSTRAINT "catalog_presentation_packaging_check" CHECK("catalog_presentation"."packaging_type" in ('closed_packaging', 'loose_units')),
	CONSTRAINT "catalog_presentation_units_check" CHECK(typeof("catalog_presentation"."units_per_presentation") = 'integer' and "catalog_presentation"."units_per_presentation" > 0 and "catalog_presentation"."units_per_presentation" <= 9007199254740991),
	CONSTRAINT "catalog_presentation_sold_only_check" CHECK("catalog_presentation"."sold_only_complete" in (0, 1)),
	CONSTRAINT "catalog_presentation_prices_check" CHECK(("catalog_presentation"."selling_price_centavos" is null or (typeof("catalog_presentation"."selling_price_centavos") = 'integer' and "catalog_presentation"."selling_price_centavos" >= 0 and "catalog_presentation"."selling_price_centavos" <= 9007199254740991))
        and ("catalog_presentation"."cost_centavos" is null or (typeof("catalog_presentation"."cost_centavos") = 'integer' and "catalog_presentation"."cost_centavos" >= 0 and "catalog_presentation"."cost_centavos" <= 9007199254740991))),
	CONSTRAINT "catalog_presentation_times_check" CHECK(typeof("catalog_presentation"."created_at") = 'integer' and "catalog_presentation"."created_at" >= 0 and typeof("catalog_presentation"."updated_at") = 'integer' and "catalog_presentation"."updated_at" >= "catalog_presentation"."created_at")
);
--> statement-breakpoint
CREATE INDEX `catalog_presentation_variant_idx` ON `catalog_presentation` (`variant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_presentation_combination_idx` ON `catalog_presentation` (`variant_id`,`packaging_type`,`units_per_presentation`,`sold_only_complete`);--> statement-breakpoint
CREATE TABLE `catalog_product` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived_at` integer,
	CONSTRAINT "catalog_product_id_check" CHECK(length(trim("catalog_product"."id")) > 0),
	CONSTRAINT "catalog_product_name_check" CHECK(length(trim("catalog_product"."name")) > 0),
	CONSTRAINT "catalog_product_archived_check" CHECK("catalog_product"."archived_at" is null or (typeof("catalog_product"."archived_at") = 'integer' and "catalog_product"."archived_at" >= 0)),
	CONSTRAINT "catalog_product_times_check" CHECK(typeof("catalog_product"."created_at") = 'integer' and "catalog_product"."created_at" >= 0 and typeof("catalog_product"."updated_at") = 'integer' and "catalog_product"."updated_at" >= "catalog_product"."created_at")
);
--> statement-breakpoint
CREATE TABLE `catalog_variant` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`size` text,
	`color` text,
	`design` text,
	`material` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived_at` integer,
	FOREIGN KEY (`product_id`) REFERENCES `catalog_product`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "catalog_variant_archived_check" CHECK("catalog_variant"."archived_at" is null or (typeof("catalog_variant"."archived_at") = 'integer' and "catalog_variant"."archived_at" >= 0)),
	CONSTRAINT "catalog_variant_id_check" CHECK(length(trim("catalog_variant"."id")) > 0),
	CONSTRAINT "catalog_variant_attributes_check" CHECK(("catalog_variant"."size" is null or (typeof("catalog_variant"."size") = 'text' and length(trim("catalog_variant"."size")) > 0 and "catalog_variant"."size" = trim("catalog_variant"."size")))
        and ("catalog_variant"."color" is null or (typeof("catalog_variant"."color") = 'text' and length(trim("catalog_variant"."color")) > 0 and "catalog_variant"."color" = trim("catalog_variant"."color")))
        and ("catalog_variant"."design" is null or (typeof("catalog_variant"."design") = 'text' and length(trim("catalog_variant"."design")) > 0 and "catalog_variant"."design" = trim("catalog_variant"."design")))
        and ("catalog_variant"."material" is null or (typeof("catalog_variant"."material") = 'text' and length(trim("catalog_variant"."material")) > 0 and "catalog_variant"."material" = trim("catalog_variant"."material")))),
	CONSTRAINT "catalog_variant_times_check" CHECK(typeof("catalog_variant"."created_at") = 'integer' and "catalog_variant"."created_at" >= 0 and typeof("catalog_variant"."updated_at") = 'integer' and "catalog_variant"."updated_at" >= "catalog_variant"."created_at")
);
--> statement-breakpoint
CREATE INDEX `catalog_variant_product_idx` ON `catalog_variant` (`product_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_variant_combination_idx` ON `catalog_variant` (`product_id`,case when "size" is null then '' else "size" end,case when "color" is null then '' else "color" end,case when "design" is null then '' else "design" end,case when "material" is null then '' else "material" end);--> statement-breakpoint
CREATE TABLE `inventory_movement_idempotency` (
	`idempotency_key` text PRIMARY KEY NOT NULL,
	`movement_id` text NOT NULL,
	FOREIGN KEY (`movement_id`) REFERENCES `inventory_stock_movement`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "inventory_movement_idempotency_key_check" CHECK(typeof("inventory_movement_idempotency"."idempotency_key") = 'text'
        and length("inventory_movement_idempotency"."idempotency_key") = 36
        and "inventory_movement_idempotency"."idempotency_key" = lower("inventory_movement_idempotency"."idempotency_key")
        and substr("inventory_movement_idempotency"."idempotency_key", 9, 1) = '-'
        and substr("inventory_movement_idempotency"."idempotency_key", 14, 1) = '-'
        and substr("inventory_movement_idempotency"."idempotency_key", 19, 1) = '-'
        and substr("inventory_movement_idempotency"."idempotency_key", 24, 1) = '-'
        and length(replace("inventory_movement_idempotency"."idempotency_key", '-', '')) = 32
        and replace("inventory_movement_idempotency"."idempotency_key", '-', '') not glob '*[^0-9a-f]*'),
	CONSTRAINT "inventory_movement_idempotency_movement_check" CHECK(length(trim("inventory_movement_idempotency"."movement_id")) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inventory_movement_idempotency_movement_id_unique` ON `inventory_movement_idempotency` (`movement_id`);--> statement-breakpoint
CREATE TABLE `inventory_stock_movement` (
	`id` text PRIMARY KEY NOT NULL,
	`presentation_id` text NOT NULL,
	`kind` text NOT NULL,
	`direction` text,
	`quantity` integer NOT NULL,
	`reason` text,
	`actor_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`presentation_id`) REFERENCES `catalog_presentation`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "inventory_stock_movement_id_check" CHECK(length(trim("inventory_stock_movement"."id")) > 0),
	CONSTRAINT "inventory_stock_movement_kind_check" CHECK("inventory_stock_movement"."kind" in ('receipt', 'adjustment', 'reservation', 'reservation_release')),
	CONSTRAINT "inventory_stock_movement_direction_check" CHECK(("inventory_stock_movement"."kind" = 'adjustment' and "inventory_stock_movement"."direction" is not null and "inventory_stock_movement"."direction" in ('increase', 'decrease'))
        or ("inventory_stock_movement"."kind" <> 'adjustment' and "inventory_stock_movement"."direction" is null)),
	CONSTRAINT "inventory_stock_movement_quantity_check" CHECK(typeof("inventory_stock_movement"."quantity") = 'integer' and "inventory_stock_movement"."quantity" > 0 and "inventory_stock_movement"."quantity" <= 9007199254740991),
	CONSTRAINT "inventory_stock_movement_reason_check" CHECK("inventory_stock_movement"."reason" is null or (typeof("inventory_stock_movement"."reason") = 'text' and length(trim("inventory_stock_movement"."reason")) > 0 and "inventory_stock_movement"."reason" = trim("inventory_stock_movement"."reason"))),
	CONSTRAINT "inventory_stock_movement_actor_check" CHECK("inventory_stock_movement"."actor_id" is null or (typeof("inventory_stock_movement"."actor_id") = 'text' and length(trim("inventory_stock_movement"."actor_id")) > 0 and "inventory_stock_movement"."actor_id" = trim("inventory_stock_movement"."actor_id"))),
	CONSTRAINT "inventory_stock_movement_adjustment_reason_check" CHECK("inventory_stock_movement"."kind" <> 'adjustment' or "inventory_stock_movement"."reason" is not null),
	CONSTRAINT "inventory_stock_movement_time_check" CHECK(typeof("inventory_stock_movement"."created_at") = 'integer' and "inventory_stock_movement"."created_at" >= 0)
);
--> statement-breakpoint
CREATE INDEX `inventory_stock_movement_presentation_idx` ON `inventory_stock_movement` (`presentation_id`);--> statement-breakpoint
CREATE TABLE `customer` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`phone` text,
	`tax_id_type` text NOT NULL,
	`tax_id` text,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "customer_id_check" CHECK(length(trim("customer"."id")) > 0),
	CONSTRAINT "customer_type_check" CHECK("customer"."type" in ('individual', 'business')),
	CONSTRAINT "customer_name_check" CHECK(typeof("customer"."name") = 'text' and length(trim("customer"."name")) > 0 and "customer"."name" = trim("customer"."name") and length("customer"."name") <= 200),
	CONSTRAINT "customer_phone_check" CHECK("customer"."phone" is null or (typeof("customer"."phone") = 'text' and length(trim("customer"."phone")) > 0 and "customer"."phone" = trim("customer"."phone") and length("customer"."phone") <= 40)),
	CONSTRAINT "customer_tax_id_type_check" CHECK("customer"."tax_id_type" in ('nit', 'consumidor_final')),
	CONSTRAINT "customer_tax_id_check" CHECK(("customer"."tax_id_type" = 'nit' and "customer"."tax_id" is not null and typeof("customer"."tax_id") = 'text' and length(trim("customer"."tax_id")) > 0 and "customer"."tax_id" = trim("customer"."tax_id") and length("customer"."tax_id") <= 30)
        or ("customer"."tax_id_type" = 'consumidor_final' and "customer"."tax_id" is null)),
	CONSTRAINT "customer_archived_check" CHECK("customer"."archived_at" is null or (typeof("customer"."archived_at") = 'integer' and "customer"."archived_at" >= "customer"."created_at" and "customer"."archived_at" <= "customer"."updated_at")),
	CONSTRAINT "customer_times_check" CHECK(typeof("customer"."created_at") = 'integer' and "customer"."created_at" >= 0 and typeof("customer"."updated_at") = 'integer' and "customer"."updated_at" >= "customer"."created_at")
);
--> statement-breakpoint
CREATE TABLE `customer_delivery_address` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`address_line` text NOT NULL,
	`municipio` text,
	`departamento` text,
	`reference` text,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customer`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "customer_delivery_address_id_check" CHECK(length(trim("customer_delivery_address"."id")) > 0),
	CONSTRAINT "customer_delivery_address_line_check" CHECK(typeof("customer_delivery_address"."address_line") = 'text' and length(trim("customer_delivery_address"."address_line")) > 0 and "customer_delivery_address"."address_line" = trim("customer_delivery_address"."address_line") and length("customer_delivery_address"."address_line") <= 300),
	CONSTRAINT "customer_delivery_address_municipio_check" CHECK("customer_delivery_address"."municipio" is null or (typeof("customer_delivery_address"."municipio") = 'text' and length(trim("customer_delivery_address"."municipio")) > 0 and "customer_delivery_address"."municipio" = trim("customer_delivery_address"."municipio") and length("customer_delivery_address"."municipio") <= 100)),
	CONSTRAINT "customer_delivery_address_departamento_check" CHECK("customer_delivery_address"."departamento" is null or (typeof("customer_delivery_address"."departamento") = 'text' and length(trim("customer_delivery_address"."departamento")) > 0 and "customer_delivery_address"."departamento" = trim("customer_delivery_address"."departamento") and length("customer_delivery_address"."departamento") <= 100)),
	CONSTRAINT "customer_delivery_address_reference_check" CHECK("customer_delivery_address"."reference" is null or (typeof("customer_delivery_address"."reference") = 'text' and length(trim("customer_delivery_address"."reference")) > 0 and "customer_delivery_address"."reference" = trim("customer_delivery_address"."reference") and length("customer_delivery_address"."reference") <= 300)),
	CONSTRAINT "customer_delivery_address_archived_check" CHECK("customer_delivery_address"."archived_at" is null or (typeof("customer_delivery_address"."archived_at") = 'integer' and "customer_delivery_address"."archived_at" >= "customer_delivery_address"."created_at" and "customer_delivery_address"."archived_at" <= "customer_delivery_address"."updated_at")),
	CONSTRAINT "customer_delivery_address_times_check" CHECK(typeof("customer_delivery_address"."created_at") = 'integer' and "customer_delivery_address"."created_at" >= 0 and typeof("customer_delivery_address"."updated_at") = 'integer' and "customer_delivery_address"."updated_at" >= "customer_delivery_address"."created_at")
);
--> statement-breakpoint
CREATE INDEX `customer_delivery_address_customer_idx` ON `customer_delivery_address` (`customer_id`);--> statement-breakpoint
CREATE TABLE `staff_audit_event` (
	`id` text PRIMARY KEY NOT NULL,
	`event_type` text NOT NULL,
	`actor_user_id` text,
	`target_user_id` text,
	`target_invitation_id` text,
	`occurred_at` integer NOT NULL,
	`details` text DEFAULT '{}' NOT NULL,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`target_user_id`) REFERENCES `user`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`target_invitation_id`) REFERENCES `staff_invitation`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "staff_audit_event_id_check" CHECK(length(trim("staff_audit_event"."id")) > 0),
	CONSTRAINT "staff_audit_event_type_check" CHECK(length(trim("staff_audit_event"."event_type")) > 0),
	CONSTRAINT "staff_audit_event_occurred_check" CHECK(typeof("staff_audit_event"."occurred_at") = 'integer' and "staff_audit_event"."occurred_at" >= 0),
	CONSTRAINT "staff_audit_event_target_check" CHECK("staff_audit_event"."target_user_id" is not null or "staff_audit_event"."target_invitation_id" is not null),
	CONSTRAINT "staff_audit_event_details_check" CHECK(json_valid("staff_audit_event"."details") and json_type("staff_audit_event"."details") = 'object')
);
--> statement-breakpoint
CREATE INDEX `staff_audit_event_target_user_idx` ON `staff_audit_event` (`target_user_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `staff_audit_event_target_invitation_idx` ON `staff_audit_event` (`target_invitation_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `staff_audit_event_actor_idx` ON `staff_audit_event` (`actor_user_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `staff_bootstrap_history` (
	`singleton` integer PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`bootstrapped_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "staff_bootstrap_singleton_check" CHECK("staff_bootstrap_history"."singleton" = 1),
	CONSTRAINT "staff_bootstrap_time_check" CHECK(typeof("staff_bootstrap_history"."bootstrapped_at") = 'integer' and "staff_bootstrap_history"."bootstrapped_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `staff_bootstrap_history_user_id_unique` ON `staff_bootstrap_history` (`user_id`);--> statement-breakpoint
CREATE TABLE `staff_invitation` (
	`id` text PRIMARY KEY NOT NULL,
	`destination_email` text NOT NULL,
	`token_digest` text NOT NULL,
	`invited_by_user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`accepted_by_user_id` text,
	`accepted_at` integer,
	`revoked_at` integer,
	FOREIGN KEY (`invited_by_user_id`) REFERENCES `user`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`accepted_by_user_id`) REFERENCES `user`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "staff_invitation_id_check" CHECK(length(trim("staff_invitation"."id")) > 0),
	CONSTRAINT "staff_invitation_digest_check" CHECK(length(trim("staff_invitation"."token_digest")) > 0),
	CONSTRAINT "staff_invitation_created_check" CHECK(typeof("staff_invitation"."created_at") = 'integer' and "staff_invitation"."created_at" >= 0),
	CONSTRAINT "staff_invitation_expiry_check" CHECK("staff_invitation"."expires_at" = "staff_invitation"."created_at" + 86400000),
	CONSTRAINT "staff_invitation_destination_check" CHECK(length("staff_invitation"."destination_email") > 3
        and "staff_invitation"."destination_email" = lower(trim("staff_invitation"."destination_email"))
        and instr("staff_invitation"."destination_email", '@') > 1
        and instr("staff_invitation"."destination_email", '@') < length("staff_invitation"."destination_email")
        and "staff_invitation"."destination_email" not glob '* *'),
	CONSTRAINT "staff_invitation_acceptance_pair_check" CHECK(("staff_invitation"."accepted_by_user_id" is null) = ("staff_invitation"."accepted_at" is null)),
	CONSTRAINT "staff_invitation_decision_exclusion_check" CHECK("staff_invitation"."accepted_by_user_id" is null or "staff_invitation"."revoked_at" is null),
	CONSTRAINT "staff_invitation_times_check" CHECK(("staff_invitation"."accepted_at" is null or (typeof("staff_invitation"."accepted_at") = 'integer' and "staff_invitation"."accepted_at" >= "staff_invitation"."created_at" and "staff_invitation"."accepted_at" <= "staff_invitation"."expires_at"))
        and ("staff_invitation"."revoked_at" is null or (typeof("staff_invitation"."revoked_at") = 'integer' and "staff_invitation"."revoked_at" >= "staff_invitation"."created_at")))
);
--> statement-breakpoint
CREATE INDEX `staff_invitation_destination_idx` ON `staff_invitation` (`destination_email`,`created_at`);--> statement-breakpoint
CREATE INDEX `staff_invitation_expires_idx` ON `staff_invitation` (`expires_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `staff_invitation_token_digest_unique` ON `staff_invitation` (`token_digest`);--> statement-breakpoint
CREATE TABLE `staff_invitation_role` (
	`invitation_id` text NOT NULL,
	`role` text NOT NULL,
	PRIMARY KEY(`invitation_id`, `role`),
	FOREIGN KEY (`invitation_id`) REFERENCES `staff_invitation`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "staff_invitation_role_check" CHECK("staff_invitation_role"."role" in ('administration', 'sales', 'fulfillment'))
);
--> statement-breakpoint
CREATE TABLE `staff_membership` (
	`user_id` text PRIMARY KEY NOT NULL,
	`active` integer DEFAULT 0 NOT NULL,
	`provenance` text NOT NULL,
	`invitation_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`invitation_id`) REFERENCES `staff_invitation`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "staff_membership_active_check" CHECK("staff_membership"."active" in (0, 1)),
	CONSTRAINT "staff_membership_provenance_check" CHECK("staff_membership"."provenance" in ('bootstrap', 'invitation')),
	CONSTRAINT "staff_membership_invitation_provenance_check" CHECK(("staff_membership"."provenance" = 'bootstrap' and "staff_membership"."invitation_id" is null)
        or ("staff_membership"."provenance" = 'invitation' and "staff_membership"."invitation_id" is not null)),
	CONSTRAINT "staff_membership_times_check" CHECK(typeof("staff_membership"."created_at") = 'integer' and "staff_membership"."created_at" >= 0
        and typeof("staff_membership"."updated_at") = 'integer' and "staff_membership"."updated_at" >= 0
        and "staff_membership"."updated_at" >= "staff_membership"."created_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `staff_membership_invitation_id_unique` ON `staff_membership` (`invitation_id`);--> statement-breakpoint
CREATE TABLE `staff_membership_role` (
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	PRIMARY KEY(`user_id`, `role`),
	FOREIGN KEY (`user_id`) REFERENCES `staff_membership`(`user_id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "staff_membership_role_check" CHECK("staff_membership_role"."role" in ('administration', 'sales', 'fulfillment'))
);
--> statement-breakpoint
CREATE INDEX `staff_membership_role_role_idx` ON `staff_membership_role` (`role`,`user_id`);