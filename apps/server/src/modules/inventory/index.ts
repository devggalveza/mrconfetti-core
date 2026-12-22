import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import {
  getInventoryStockRoute,
  listInventoryMovementsRoute,
  listInventoryStockRoute,
  recordInventoryMovementRoute,
} from "@mrconfetti-core/api";
import {
  isInventoryError,
  type InventoryErrorCode,
  type InventoryMovementHistoryView,
  type InventoryStockView,
  type ListInventoryInput,
  type ListInventoryMovementsInput,
  type RecordStockMovementInput,
  type StockMovementView,
} from "@mrconfetti-core/db/inventory/inventory";

import {
  createStaffGuard,
  readSessionUserId,
  type StaffLookup,
} from "../../lib/staff-authorization";
import type { SessionLookup } from "../private";

export type InventoryStockReader = (presentationId: string) => Promise<InventoryStockView>;
export type InventoryLister = (input?: ListInventoryInput) => Promise<InventoryStockView[]>;
export type InventoryMovementHistoryReader = (
  presentationId: string,
  input?: ListInventoryMovementsInput,
) => Promise<InventoryMovementHistoryView[]>;
export type InventoryMovementRecorder = (
  input: RecordStockMovementInput,
) => Promise<StockMovementView>;

export type InventoryRouteDependencies = {
  getSession: SessionLookup;
  getStaffMembership: StaffLookup;
  getPresentationStock: InventoryStockReader;
  listInventoryStock: InventoryLister;
  listInventoryMovements: InventoryMovementHistoryReader;
  recordStockMovement: InventoryMovementRecorder;
};

type MappedInventoryError = {
  status: 400 | 404 | 409 | 500;
  message: string;
};

const ERROR_RESPONSES: Record<InventoryErrorCode, MappedInventoryError> = {
  INVALID_INPUT: { status: 400, message: "Invalid request" },
  INVALID_DATABASE_PATH: { status: 500, message: "Internal server error" },
  PRESENTATION_NOT_FOUND: { status: 404, message: "Catalog presentation not found" },
  PRESENTATION_ARCHIVED: { status: 409, message: "Catalog presentation is archived" },
  INSUFFICIENT_AVAILABLE: {
    status: 409,
    message: "Available stock cannot cover the reservation",
  },
  ADJUSTMENT_BELOW_RESERVED: {
    status: 409,
    message: "Adjustment would move on-hand stock below reserved stock",
  },
  RELEASE_EXCEEDS_RESERVED: {
    status: 409,
    message: "Release exceeds currently reserved stock",
  },
  IDEMPOTENCY_KEY_CONFLICT: {
    status: 409,
    message: "Idempotency key already used with a different request",
  },
  FOREIGN_KEYS_DISABLED: { status: 500, message: "Internal server error" },
  CONCURRENCY_CONFLICT: { status: 409, message: "Conflict" },
  PERSISTENCE_FAILED: { status: 500, message: "Internal server error" },
};

function mapInventoryError(error: unknown): MappedInventoryError {
  if (isInventoryError(error)) {
    const mapped = ERROR_RESPONSES[error.code];
    if (mapped !== undefined) {
      return mapped;
    }
  }
  return { status: 500, message: "Internal server error" };
}

export function registerInventoryRoutes(
  app: OpenAPIHono,
  dependencies: InventoryRouteDependencies,
) {
  const {
    getSession,
    getStaffMembership,
    getPresentationStock,
    listInventoryStock,
    listInventoryMovements,
    recordStockMovement,
  } = dependencies;

  const guard = createStaffGuard({ getSession, getStaffMembership });
  const readGuard = guard("stock:read");
  const manageGuard = guard("stock:manage");

  app.openapi(
    createRoute({ ...listInventoryStockRoute, middleware: readGuard }),
    async (c) => {
      const query = c.req.valid("query");
      try {
        const rows = await listInventoryStock({
          query: query.query,
          includeArchived: query.includeArchived,
          limit: query.limit,
          after: query.after,
        });
        return c.json(rows, 200);
      } catch (error) {
        const mapped = mapInventoryError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
    },
  );

  app.openapi(
    createRoute({ ...getInventoryStockRoute, middleware: readGuard }),
    async (c) => {
      const { presentationId } = c.req.valid("param");
      try {
        const stock = await getPresentationStock(presentationId);
        return c.json(stock, 200);
      } catch (error) {
        const mapped = mapInventoryError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
    },
  );

  app.openapi(
    createRoute({ ...listInventoryMovementsRoute, middleware: readGuard }),
    async (c) => {
      const { presentationId } = c.req.valid("param");
      const query = c.req.valid("query");
      try {
        const movements = await listInventoryMovements(presentationId, {
          limit: query.limit,
          after: query.after,
        });
        return c.json(movements, 200);
      } catch (error) {
        const mapped = mapInventoryError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
    },
  );

  app.openapi(
    createRoute({ ...recordInventoryMovementRoute, middleware: manageGuard }),
    async (c) => {
      const userId = await readSessionUserId(getSession, c.req.raw.headers);
      if (userId === null) {
        return c.json({ message: "Authentication required" }, 401);
      }
      const { presentationId } = c.req.valid("param");
      const body = c.req.valid("json");
      const headers = c.req.valid("header");
      try {
        const movement = await recordStockMovement({
          ...body,
          presentationId,
          actorId: userId,
          idempotencyKey: headers["idempotency-key"],
        });
        return c.json(movement, 201);
      } catch (error) {
        const mapped = mapInventoryError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
    },
  );
}
