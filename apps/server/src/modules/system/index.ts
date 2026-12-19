import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { createOpenApiDocument, HealthResponseSchema } from "@mrconfetti-core/api";
import { apiReference } from "@scalar/hono-api-reference";

export function registerSystemRoutes(app: OpenAPIHono) {
  const healthRoute = createRoute({
    method: "get",
    path: "/health",
    tags: ["System"],
    responses: {
      200: {
        description: "Service health",
        content: {
          "application/json": {
            schema: HealthResponseSchema,
          },
        },
      },
    },
  });

  app.openapi(healthRoute, (c) => {
    return c.json({ status: "ok" as const });
  });
}

export function registerSystemDocumentation(app: OpenAPIHono) {
  app.doc("/openapi.json", createOpenApiDocument());
  app.get("/docs", apiReference({ spec: { url: "/openapi.json" } }));
}
