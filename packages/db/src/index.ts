import { createClient } from "@libsql/client";
import { env } from "@mrconfetti-core/env/server";
import { drizzle } from "drizzle-orm/libsql";

import * as schema from "./schema/index";

const client = createClient({
  url: env.DATABASE_URL,
});

export const db = drizzle({ client, schema });
