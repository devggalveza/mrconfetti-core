import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import {
  createMigratedDatabaseFile,
  migrateDatabase,
} from "./helpers/migrations";
import { openStaffClient } from "./helpers/staff";

const EXPECTED_TABLES = [
  "account",
  "catalog_category",
  "catalog_presentation",
  "catalog_product",
  "catalog_product_tag",
  "catalog_tag",
  "catalog_variant",
  "catalog_variant_attribute",
  "catalog_variant_attribute_value",
  "customer",
  "customer_delivery_address",
  "inventory_movement_idempotency",
  "inventory_package_opening",
  "inventory_stock_movement",
  "order_settings",
  "sales_order",
  "sales_order_event",
  "sales_order_idempotency",
  "sales_order_line",
  "session",
  "staff_audit_event",
  "staff_bootstrap_history",
  "staff_invitation",
  "staff_invitation_role",
  "staff_membership",
  "staff_membership_role",
  "task",
  "user",
  "verification",
];

const EXPECTED_STAFF_TRIGGERS = [
  "staff_audit_event_insert_no_collision",
  "staff_audit_event_no_delete",
  "staff_audit_event_no_update",
  "staff_audit_event_reject_tokens",
  "staff_bootstrap_history_insert_no_collision",
  "staff_bootstrap_history_no_delete",
  "staff_bootstrap_history_no_update",
  "staff_bootstrap_history_requires_verified_user",
  "staff_invitation_acceptance_verified_email",
  "staff_invitation_core_immutable",
  "staff_invitation_decision_immutable",
  "staff_invitation_insert_no_collision",
  "staff_invitation_insert_pending",
  "staff_invitation_requires_active_administrator",
  "staff_invitation_role_delete_after_decision",
  "staff_invitation_role_insert_after_decision",
  "staff_invitation_role_update_after_decision",
  "staff_membership_bootstrap_requires_verified_history",
  "staff_membership_insert_no_collision",
  "staff_membership_invitation_requires_acceptance",
  "staff_membership_no_delete",
  "staff_membership_reactivation_guard",
  "staff_membership_reactivation_roles",
  "staff_membership_role_insert_authorized",
  "staff_membership_role_update_authorized",
  "staff_membership_update_invariants",
];

function schemaSnapshot(dbPath: string): {
  tables: string[];
  triggers: string[];
  indexes: string[];
  sql: Record<string, string>;
  migrations: unknown[];
} {
  const db = new DatabaseSync(dbPath);
  try {
    const rows = (sql: string): Record<string, unknown>[] => db.prepare(sql).all();
    return {
      tables: rows(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '__drizzle_migrations' ORDER BY name",
      ).map((row) => String(row.name)),
      triggers: rows(
        "SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name",
      ).map((row) => String(row.name)),
      indexes: rows(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      ).map((row) => String(row.name)),
      sql: Object.fromEntries(
        rows(
          "SELECT name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name <> '__drizzle_migrations' ORDER BY type, name",
        ).map((row) => [String(row.name), String(row.sql)]),
      ),
      migrations: rows("SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at"),
    };
  } finally {
    db.close();
  }
}

describe("drizzle migration history", () => {
  it("migrates an empty database from the generated history and reapplying is a no-op", async () => {
    const database = await createMigratedDatabaseFile("drizzle-migrations-");
    try {
      const first = schemaSnapshot(database.dbPath);
      expect(first.tables).toEqual(EXPECTED_TABLES);
      expect(first.triggers).toEqual(EXPECTED_STAFF_TRIGGERS);
      expect(first.indexes).toEqual(
        expect.arrayContaining([
          "catalog_category_parent_idx",
          "catalog_category_root_name_idx",
          "catalog_category_sibling_name_idx",
          "catalog_presentation_combination_idx",
          "catalog_presentation_variant_idx",
          "catalog_product_category_idx",
          "catalog_product_tag_tag_idx",
          "catalog_tag_normalized_name_idx",
          "catalog_variant_combination_idx",
          "catalog_variant_product_idx",
          "catalog_variant_attribute_product_idx",
          "catalog_variant_attribute_product_name_idx",
          "catalog_variant_attribute_value_attribute_idx",
          "customer_delivery_address_customer_idx",
          "inventory_stock_movement_order_idx",
          "inventory_stock_movement_presentation_idx",
          "sales_order_created_idx",
          "sales_order_event_order_position_idx",
          "sales_order_line_order_position_idx",
          "sales_order_line_order_presentation_idx",
          "sales_order_status_created_idx",
          "staff_audit_event_actor_idx",
          "staff_audit_event_target_invitation_idx",
          "staff_audit_event_target_user_idx",
          "staff_invitation_destination_idx",
          "staff_invitation_expires_idx",
          "staff_membership_role_role_idx",
        ]),
      );
      expect(first.migrations).toHaveLength(6);

      const client = openStaffClient(database.dbPath);
      try {
        await client.execute({
          sql: "INSERT INTO user (id, name, email, email_verified, image, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          args: ["user-1", "User", "user@example.test", 1, null, 1000, 1000],
        });
        await migrateDatabase(client);
        const users = await client.execute("SELECT id FROM user");
        expect(users.rows.map((row) => String(row.id))).toEqual(["user-1"]);
      } finally {
        client.close();
      }
      const second = schemaSnapshot(database.dbPath);
      expect(second).toEqual(first);
    } finally {
      await database.dispose();
    }
  });
});
