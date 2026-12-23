import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import {
  approveOrderPaymentRoute,
  cancelOrderRoute,
  createOrderRoute,
  getOrderRoute,
  getOrderSettingsRoute,
  listOrdersRoute,
  rejectOrderPaymentRoute,
  submitOrderPaymentReviewRoute,
  updateOrderSettingsRoute,
} from "@mrconfetti-core/api";
import {
  isOrderError,
  type CancelOrderInput,
  type CreateOrderInput,
  type ListOrdersInput,
  type OrderErrorCode,
  type OrderSettingsView,
  type OrderTransitionInput,
  type OrderView,
  type RejectOrderPaymentInput,
  type UpdateOrderSettingsInput,
} from "@mrconfetti-core/db/orders/orders";

import {
  createStaffGuard,
  readSessionUserId,
  readStaffCapabilities,
  type StaffLookup,
} from "../../lib/staff-authorization";
import type { SessionLookup } from "../private";

export type OrderCreator = (input: CreateOrderInput) => Promise<OrderView>;
export type OrderLister = (input?: ListOrdersInput) => Promise<OrderView[]>;
export type OrderReader = (orderId: string) => Promise<OrderView | null>;
export type OrderPaymentReviewSubmitter = (input: OrderTransitionInput) => Promise<OrderView>;
export type OrderPaymentApprover = (input: OrderTransitionInput) => Promise<OrderView>;
export type OrderPaymentRejecter = (input: RejectOrderPaymentInput) => Promise<OrderView>;
export type OrderCanceller = (input: CancelOrderInput) => Promise<OrderView>;
export type OrderSettingsReader = () => Promise<OrderSettingsView>;
export type OrderSettingsUpdater = (input: UpdateOrderSettingsInput) => Promise<OrderSettingsView>;

export type OrdersRouteDependencies = {
  getSession: SessionLookup;
  getStaffMembership: StaffLookup;
  createOrder: OrderCreator;
  listOrders: OrderLister;
  getOrder: OrderReader;
  submitOrderForPaymentReview: OrderPaymentReviewSubmitter;
  approveOrderPayment: OrderPaymentApprover;
  rejectOrderPayment: OrderPaymentRejecter;
  cancelOrder: OrderCanceller;
  getOrderSettings: OrderSettingsReader;
  updateOrderSettings: OrderSettingsUpdater;
};

type MappedOrderError = {
  status: 400 | 403 | 404 | 409 | 500;
  message: string;
};

const ERROR_RESPONSES: Record<OrderErrorCode, MappedOrderError> = {
  INVALID_INPUT: { status: 400, message: "Invalid request" },
  INVALID_DATABASE_PATH: { status: 500, message: "Internal server error" },
  PRESENTATION_NOT_FOUND: { status: 404, message: "Catalog presentation not found" },
  PRESENTATION_ARCHIVED: { status: 409, message: "Catalog presentation is archived" },
  PRICE_MISSING: { status: 409, message: "Catalog presentation has no selling price" },
  INSUFFICIENT_AVAILABLE: {
    status: 409,
    message: "Available stock cannot cover the order line",
  },
  TOTAL_OUT_OF_RANGE: { status: 400, message: "Order total is out of range" },
  CUSTOMER_NOT_FOUND: { status: 404, message: "Customer not found" },
  CUSTOMER_ARCHIVED: { status: 409, message: "Customer is archived" },
  ADDRESS_NOT_FOUND: { status: 404, message: "Customer delivery address not found" },
  ADDRESS_ARCHIVED: { status: 409, message: "Customer delivery address is archived" },
  ORDER_NOT_FOUND: { status: 404, message: "Order not found" },
  ORDER_STATE_CONFLICT: { status: 409, message: "Order state does not allow this operation" },
  ORDER_EXPIRED: { status: 409, message: "Order deadline has passed" },
  ORDER_CANCELLATION_FORBIDDEN: { status: 403, message: "Permission denied" },
  IDEMPOTENCY_KEY_CONFLICT: {
    status: 409,
    message: "Idempotency key already used with a different request",
  },
  RELEASE_EXCEEDS_RESERVED: {
    status: 409,
    message: "Release exceeds currently reserved stock",
  },
  FOREIGN_KEYS_DISABLED: { status: 500, message: "Internal server error" },
  CONCURRENCY_CONFLICT: { status: 409, message: "Conflict" },
  PERSISTENCE_FAILED: { status: 500, message: "Internal server error" },
};

function mapOrderError(error: unknown): MappedOrderError {
  if (isOrderError(error)) {
    const mapped = ERROR_RESPONSES[error.code];
    if (mapped !== undefined) {
      return mapped;
    }
  }
  return { status: 500, message: "Internal server error" };
}

async function hasUnexpectedBody(request: Request): Promise<boolean> {
  const text = await request.text();
  if (text.trim() === "") {
    return false;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return !(
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      Object.keys(parsed).length === 0
    );
  } catch {
    return true;
  }
}

export function registerOrdersRoutes(
  app: OpenAPIHono,
  dependencies: OrdersRouteDependencies,
) {
  const {
    getSession,
    getStaffMembership,
    createOrder,
    listOrders,
    getOrder,
    submitOrderForPaymentReview,
    approveOrderPayment,
    rejectOrderPayment,
    cancelOrder,
    getOrderSettings,
    updateOrderSettings,
  } = dependencies;

  const guard = createStaffGuard({ getSession, getStaffMembership });
  const manageGuard = guard("orders:manage");
  const administerGuard = guard("orders:administer");

  app.openapi(
    createRoute({ ...listOrdersRoute, middleware: manageGuard }),
    async (c) => {
      const query = c.req.valid("query");
      try {
        const orders = await listOrders({
          status: query.status,
          limit: query.limit,
          after: query.after,
        });
        return c.json(orders, 200);
      } catch (error) {
        const mapped = mapOrderError(error);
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
    createRoute({ ...createOrderRoute, middleware: manageGuard }),
    async (c) => {
      const userId = await readSessionUserId(getSession, c.req.raw.headers);
      if (userId === null) {
        return c.json({ message: "Authentication required" }, 401);
      }
      const body = c.req.valid("json");
      const headers = c.req.valid("header");
      try {
        const order = await createOrder({
          idempotencyKey: headers["idempotency-key"],
          actorId: userId,
          customer: body.customer,
          lines: body.lines,
        });
        return c.json(order, 201);
      } catch (error) {
        const mapped = mapOrderError(error);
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
    createRoute({ ...getOrderSettingsRoute, middleware: administerGuard }),
    async (c) => {
      try {
        const settings = await getOrderSettings();
        return c.json(settings, 200);
      } catch (error) {
        const mapped = mapOrderError(error);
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
    createRoute({ ...updateOrderSettingsRoute, middleware: administerGuard }),
    async (c) => {
      const body = c.req.valid("json");
      try {
        const settings = await updateOrderSettings({ expiryHours: body.expiryHours });
        return c.json(settings, 200);
      } catch (error) {
        const mapped = mapOrderError(error);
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
    createRoute({ ...getOrderRoute, middleware: manageGuard }),
    async (c) => {
      const { orderId } = c.req.valid("param");
      try {
        const order = await getOrder(orderId);
        if (order === null) {
          return c.json({ message: "Order not found" }, 404);
        }
        return c.json(order, 200);
      } catch (error) {
        const mapped = mapOrderError(error);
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
    createRoute({ ...submitOrderPaymentReviewRoute, middleware: manageGuard }),
    async (c) => {
      if (await hasUnexpectedBody(c.req.raw)) {
        return c.json({ message: "Invalid request" }, 400);
      }
      const userId = await readSessionUserId(getSession, c.req.raw.headers);
      if (userId === null) {
        return c.json({ message: "Authentication required" }, 401);
      }
      const { orderId } = c.req.valid("param");
      try {
        const order = await submitOrderForPaymentReview({ orderId, actorId: userId });
        return c.json(order, 200);
      } catch (error) {
        const mapped = mapOrderError(error);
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
    createRoute({ ...approveOrderPaymentRoute, middleware: administerGuard }),
    async (c) => {
      if (await hasUnexpectedBody(c.req.raw)) {
        return c.json({ message: "Invalid request" }, 400);
      }
      const userId = await readSessionUserId(getSession, c.req.raw.headers);
      if (userId === null) {
        return c.json({ message: "Authentication required" }, 401);
      }
      const { orderId } = c.req.valid("param");
      try {
        const order = await approveOrderPayment({ orderId, actorId: userId });
        return c.json(order, 200);
      } catch (error) {
        const mapped = mapOrderError(error);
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
    createRoute({ ...rejectOrderPaymentRoute, middleware: administerGuard }),
    async (c) => {
      const userId = await readSessionUserId(getSession, c.req.raw.headers);
      if (userId === null) {
        return c.json({ message: "Authentication required" }, 401);
      }
      const { orderId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const order = await rejectOrderPayment({
          orderId,
          actorId: userId,
          reason: body.reason,
        });
        return c.json(order, 200);
      } catch (error) {
        const mapped = mapOrderError(error);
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
    createRoute({ ...cancelOrderRoute, middleware: manageGuard }),
    async (c) => {
      const userId = await readSessionUserId(getSession, c.req.raw.headers);
      if (userId === null) {
        return c.json({ message: "Authentication required" }, 401);
      }
      const capabilities = await readStaffCapabilities(
        { getSession, getStaffMembership },
        c.req.raw.headers,
      );
      if (capabilities === null) {
        return c.json({ message: "Permission denied" }, 403);
      }
      const { orderId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const order = await cancelOrder({
          orderId,
          actorId: userId,
          reason: body.reason,
          canCancelBeyondAwaitingPayment: capabilities.has("orders:administer"),
        });
        return c.json(order, 200);
      } catch (error) {
        const mapped = mapOrderError(error);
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
