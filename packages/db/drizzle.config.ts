import dotenv from "dotenv";
import { defineConfig } from "drizzle-kit";

dotenv.config({
  path: "../../apps/server/.env",
});

export default defineConfig({
  schema: [
    "./src/schema/auth.ts",
    "./src/schema/task.ts",
    "./src/catalog/schema.ts",
    "./src/inventory/schema.ts",
    "./src/customers/schema.ts",
    "./src/orders/schema.ts",
    "./src/staff/schema.ts",
  ],
  out: "./src/migrations",
  dialect: "turso",
  dbCredentials: {
    url: process.env.DATABASE_URL || "",
  },
});
