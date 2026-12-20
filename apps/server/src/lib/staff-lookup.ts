import { getActiveVerifiedStaff, type StaffClient } from "@mrconfetti-core/db/staff/lifecycle";

import type { StaffLookup } from "./staff-authorization";

export function createStaffLookup(client: StaffClient): StaffLookup {
  return async (userId) => {
    try {
      const staff = await getActiveVerifiedStaff(client, userId);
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
