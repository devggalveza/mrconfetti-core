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
  const client = database.client;
  return createApp({
    corsOrigin: "http://localhost:3001",
    auth: {
      handler: async () => new Response("unexpected"),
      getSession: options.session ?? sessionFor(null),
    },
    getStaffMembership: options.lookup ?? membershipFor([]),
    listCustomers: (input) => listCustomers(client, input),
    getCustomer: (customerId) => getCustomer(client, customerId),
    createCustomer: (input) => createCustomer(client, input),
    updateCustomer: (input) => updateCustomer(client, input),
    archiveCustomer: (customerId) => archiveCustomer(client, { customerId }),
    unarchiveCustomer: (customerId) => unarchiveCustomer(client, { customerId }),
    addCustomerAddress: (input) => addCustomerAddress(client, input),
    updateCustomerAddress: (input) => updateCustomerAddress(client, input),
    archiveCustomerAddress: (input) => archiveCustomerAddress(client, input),
    unarchiveCustomerAddress: (input) => unarchiveCustomerAddress(client, input),
  });
}
