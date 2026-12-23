import type { Database } from "@mrconfetti-core/db/database";
import { getActiveVerifiedStaff } from "@mrconfetti-core/db/staff/lifecycle";

import type { StaffLookup } from "./staff-authorization";

export function createStaffLookup<TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
): StaffLookup {
  return async (userId) => {
    try {
      const staff = await getActiveVerifiedStaff(db, userId);
      if (staff === null || staff.active !== true) {
        return null;
      }
      return {
        active: true,
        invitation: { source: "administration", accepted: true },
        roles: staff.roles,
      };
    } catch {
      return null;
    }
  };
}
