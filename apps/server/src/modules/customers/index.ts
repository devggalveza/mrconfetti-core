import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import {
  addCustomerAddressRoute,
  archiveCustomerAddressRoute,
  archiveCustomerRoute,
  createCustomerRoute,
  getCustomerRoute,
  listCustomersRoute,
  unarchiveCustomerAddressRoute,
  unarchiveCustomerRoute,
  updateCustomerAddressRoute,
  updateCustomerRoute,
} from "@mrconfetti-core/api";
import {
  isCustomerError,
  type AddAddressInput,
  type ArchiveAddressInput,
  type CreateCustomerInput,
  type CustomerDetailView,
  type CustomerErrorCode,
  type CustomerView,
  type DeliveryAddressView,
  type ListCustomersInput,
  type UnarchiveAddressInput,
  type UpdateAddressInput,
  type UpdateCustomerInput,
} from "@mrconfetti-core/db/customers/customers";

import { createStaffGuard, type StaffLookup } from "../../lib/staff-authorization";
import type { SessionLookup } from "../private";

export type CustomerLister = (input?: ListCustomersInput) => Promise<CustomerView[]>;
export type CustomerReader = (customerId: string) => Promise<CustomerDetailView | null>;
export type CustomerCreator = (input: CreateCustomerInput) => Promise<CustomerView>;
export type CustomerUpdater = (input: UpdateCustomerInput) => Promise<CustomerView>;
export type CustomerArchiver = (customerId: string) => Promise<CustomerView>;
export type CustomerUnarchiver = (customerId: string) => Promise<CustomerView>;
export type CustomerAddressCreator = (input: AddAddressInput) => Promise<DeliveryAddressView>;
export type CustomerAddressUpdater = (input: UpdateAddressInput) => Promise<DeliveryAddressView>;
export type CustomerAddressArchiver = (input: ArchiveAddressInput) => Promise<DeliveryAddressView>;
export type CustomerAddressUnarchiver = (
  input: UnarchiveAddressInput,
) => Promise<DeliveryAddressView>;

export type CustomersRouteDependencies = {
  getSession: SessionLookup;
  getStaffMembership: StaffLookup;
  listCustomers: CustomerLister;
  getCustomer: CustomerReader;
  createCustomer: CustomerCreator;
  updateCustomer: CustomerUpdater;
  archiveCustomer: CustomerArchiver;
  unarchiveCustomer: CustomerUnarchiver;
  addCustomerAddress: CustomerAddressCreator;
  updateCustomerAddress: CustomerAddressUpdater;
  archiveCustomerAddress: CustomerAddressArchiver;
  unarchiveCustomerAddress: CustomerAddressUnarchiver;
};

type MappedCustomerError = {
  status: 400 | 404 | 409 | 500;
  message: string;
};

const ERROR_RESPONSES: Record<CustomerErrorCode, MappedCustomerError> = {
  INVALID_INPUT: { status: 400, message: "Invalid request" },
  INVALID_DATABASE_PATH: { status: 500, message: "Internal server error" },
  CUSTOMER_NOT_FOUND: { status: 404, message: "Customer not found" },
  CUSTOMER_ARCHIVED: { status: 409, message: "Customer is archived" },
  ADDRESS_NOT_FOUND: { status: 404, message: "Customer delivery address not found" },
  FOREIGN_KEYS_DISABLED: { status: 500, message: "Internal server error" },
  CONCURRENCY_CONFLICT: { status: 409, message: "Conflict" },
  PERSISTENCE_FAILED: { status: 500, message: "Internal server error" },
};

function mapCustomerError(error: unknown): MappedCustomerError {
  if (isCustomerError(error)) {
    const mapped = ERROR_RESPONSES[error.code];
    if (mapped !== undefined) {
      return mapped;
    }
  }
  return { status: 500, message: "Internal server error" };
}

export function registerCustomersRoutes(
  app: OpenAPIHono,
  dependencies: CustomersRouteDependencies,
) {
  const {
    getSession,
    getStaffMembership,
    listCustomers,
    getCustomer,
    createCustomer,
    updateCustomer,
    archiveCustomer,
    unarchiveCustomer,
    addCustomerAddress,
    updateCustomerAddress,
    archiveCustomerAddress,
    unarchiveCustomerAddress,
  } = dependencies;

  const guard = createStaffGuard({ getSession, getStaffMembership });
  const manageGuard = guard("customers:manage");

  app.openapi(
    createRoute({ ...listCustomersRoute, middleware: manageGuard }),
    async (c) => {
      const query = c.req.valid("query");
      try {
        const customers = await listCustomers({
          query: query.query,
          limit: query.limit,
          includeArchived: query.includeArchived,
        });
        return c.json(customers, 200);
      } catch (error) {
        const mapped = mapCustomerError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
    },
  );

  app.openapi(
    createRoute({ ...createCustomerRoute, middleware: manageGuard }),
    async (c) => {
      const body = c.req.valid("json");
      try {
        const created = await createCustomer(body);
        return c.json({ ...created, addresses: [] }, 201);
      } catch (error) {
        const mapped = mapCustomerError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
    },
  );

  app.openapi(
    createRoute({ ...getCustomerRoute, middleware: manageGuard }),
    async (c) => {
      const { customerId } = c.req.valid("param");
      try {
        const customer = await getCustomer(customerId);
        if (customer === null) {
          return c.json({ message: "Customer not found" }, 404);
        }
        return c.json(customer, 200);
      } catch (error) {
        const mapped = mapCustomerError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
    },
  );

  app.openapi(
    createRoute({ ...updateCustomerRoute, middleware: manageGuard }),
    async (c) => {
      const { customerId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        await updateCustomer({ ...body, customerId });
        const customer = await getCustomer(customerId);
        if (customer === null) {
          return c.json({ message: "Customer not found" }, 404);
        }
        return c.json(customer, 200);
      } catch (error) {
        const mapped = mapCustomerError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
    },
  );

  app.openapi(
    createRoute({ ...archiveCustomerRoute, middleware: manageGuard }),
    async (c) => {
      const { customerId } = c.req.valid("param");
      try {
        await archiveCustomer(customerId);
        const customer = await getCustomer(customerId);
        if (customer === null) {
          return c.json({ message: "Customer not found" }, 404);
        }
        return c.json(customer, 200);
      } catch (error) {
        const mapped = mapCustomerError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
    },
  );

  app.openapi(
    createRoute({ ...unarchiveCustomerRoute, middleware: manageGuard }),
    async (c) => {
      const { customerId } = c.req.valid("param");
      try {
        await unarchiveCustomer(customerId);
        const customer = await getCustomer(customerId);
        if (customer === null) {
          return c.json({ message: "Customer not found" }, 404);
        }
        return c.json(customer, 200);
      } catch (error) {
        const mapped = mapCustomerError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
    },
  );

  app.openapi(
    createRoute({ ...addCustomerAddressRoute, middleware: manageGuard }),
    async (c) => {
      const { customerId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const address = await addCustomerAddress({ ...body, customerId });
        return c.json(address, 201);
      } catch (error) {
        const mapped = mapCustomerError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
    },
  );

  app.openapi(
    createRoute({ ...updateCustomerAddressRoute, middleware: manageGuard }),
    async (c) => {
      const { customerId, addressId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const address = await updateCustomerAddress({ ...body, customerId, addressId });
        return c.json(address, 200);
      } catch (error) {
        const mapped = mapCustomerError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
    },
  );

  app.openapi(
    createRoute({ ...archiveCustomerAddressRoute, middleware: manageGuard }),
    async (c) => {
      const { customerId, addressId } = c.req.valid("param");
      try {
        const address = await archiveCustomerAddress({ customerId, addressId });
        return c.json(address, 200);
      } catch (error) {
        const mapped = mapCustomerError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
    },
  );

  app.openapi(
    createRoute({ ...unarchiveCustomerAddressRoute, middleware: manageGuard }),
    async (c) => {
      const { customerId, addressId } = c.req.valid("param");
      try {
        const address = await unarchiveCustomerAddress({ customerId, addressId });
        return c.json(address, 200);
      } catch (error) {
        const mapped = mapCustomerError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
    },
  );
}
