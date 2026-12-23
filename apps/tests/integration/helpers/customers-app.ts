import type { CustomersTestDatabase } from "./customers";
import type { StaffLookup, StaffRole } from "../../../server/src/lib/staff-authorization";
import type { SessionLookup } from "../../../server/src/modules/private";
import { createApp } from "../../../server/src/app";
import {
  addCustomerAddress,
  archiveCustomer,
  archiveCustomerAddress,
  createCustomer,
  getCustomer,
  listCustomers,
  unarchiveCustomer,
  unarchiveCustomerAddress,
  updateCustomer,
  updateCustomerAddress,
} from "../../../../packages/db/src/customers/customers";

export const sessionFor = (userId: string | null): SessionLookup => async () =>
  userId === null ? null : { user: { id: userId, email: `${userId}@example.test`, name: "Person" } };

export const membershipFor = (roles: readonly StaffRole[]): StaffLookup => async () => ({
  active: true,
  invitation: { source: "administration", accepted: true },
  roles,
});

export function createCustomersApp(
  database: CustomersTestDatabase,
  options: { session?: SessionLookup; lookup?: StaffLookup } = {},
) {
  const db = database.db;
  return createApp({
    corsOrigin: "http://localhost:3001",
    auth: {
      handler: async () => new Response("unexpected"),
      getSession: options.session ?? sessionFor(null),
    },
    getStaffMembership: options.lookup ?? membershipFor([]),
    listCustomers: (input) => listCustomers(db, input),
    getCustomer: (customerId) => getCustomer(db, customerId),
    createCustomer: (input) => createCustomer(db, input),
    updateCustomer: (input) => updateCustomer(db, input),
    archiveCustomer: (customerId) => archiveCustomer(db, { customerId }),
    unarchiveCustomer: (customerId) => unarchiveCustomer(db, { customerId }),
    addCustomerAddress: (input) => addCustomerAddress(db, input),
    updateCustomerAddress: (input) => updateCustomerAddress(db, input),
    archiveCustomerAddress: (input) => archiveCustomerAddress(db, input),
    unarchiveCustomerAddress: (input) => unarchiveCustomerAddress(db, input),
  });
}
