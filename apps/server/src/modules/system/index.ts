import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { createOpenApiDocument, healthRoute } from "@mrconfetti-core/api";
import { apiReference } from "@scalar/hono-api-reference";

export function registerSystemRoutes(app: OpenAPIHono) {
  const route = createRoute(healthRoute);

  app.openapi(route, (c) => {
    return c.json({ status: "ok" as const });
  });
}

export function registerSystemDocumentation(app: OpenAPIHono) {
  app.get("/openapi.json", (c) => c.json(createOpenApiDocument()));
  app.get("/docs", apiReference({ spec: { url: "/openapi.json" } }));
}
