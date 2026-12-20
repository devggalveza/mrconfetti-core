import type { ResponseConfig } from "@asteasolutions/zod-to-openapi";

import { privateRoute, PrivateDataResponseSchema, UnauthorizedResponseSchema } from "./contracts/private";
import { healthRoute, HealthResponseSchema } from "./contracts/system";

const componentSchemas = {
  HealthResponse: HealthResponseSchema,
  PrivateDataResponse: PrivateDataResponseSchema,
  UnauthorizedResponse: UnauthorizedResponseSchema,
};

type ComponentSchemaName = keyof typeof componentSchemas;

type OpenApiResponse = {
  description: string;
  content: {
    "application/json": {
      schema: { $ref: string };
    };
  };
};

type HealthOperation = {
  tags: string[];
  responses: {
    "200": OpenApiResponse;
  };
};

type PrivateOperation = {
  tags: string[];
  security: Array<Record<string, string[]>>;
  responses: {
    "200": OpenApiResponse;
    "401": OpenApiResponse;
  };
};

function toSchemaReference(schema: unknown) {
  const entry = (Object.entries(componentSchemas) as Array<[ComponentSchemaName, unknown]>).find(
    ([, candidate]) => candidate === schema,
  );

  if (!entry) {
    throw new Error("Contract response schema is not registered as an OpenAPI component.");
  }

  return { $ref: `#/components/schemas/${entry[0]}` };
}

function toOpenApiResponse(response: ResponseConfig): OpenApiResponse {
  const media = response.content?.["application/json"];

  if (!media) {
    throw new Error("Contract responses must declare application/json content.");
  }

  return {
    description: response.description,
    content: {
      "application/json": {
        schema: toSchemaReference(media.schema),
      },
    },
  };
}

function cloneSecurity(
  security: ReadonlyArray<Record<string, readonly string[]>>,
): Array<Record<string, string[]>> {
  return security.map((requirement) =>
    Object.fromEntries(
      Object.entries(requirement).map(([scheme, scopes]) => [scheme, [...scopes]]),
    ),
  );
}

function createHealthOperation(): HealthOperation {
  return {
    tags: [...healthRoute.tags],
    responses: {
      "200": toOpenApiResponse(healthRoute.responses[200]),
    },
  };
}

function createPrivateOperation(): PrivateOperation {
  return {
    tags: [...privateRoute.tags],
    security: cloneSecurity(privateRoute.security),
    responses: {
      "200": toOpenApiResponse(privateRoute.responses[200]),
      "401": toOpenApiResponse(privateRoute.responses[401]),
    },
  };
}

function createComponents() {
  return {
    schemas: {
      HealthResponse: {
        type: "object",
        required: ["status"],
        properties: {
          status: {
            type: "string",
            enum: ["ok"],
          },
        },
      },
      PrivateDataResponse: {
        type: "object",
        required: ["message", "user"],
        properties: {
          message: { type: "string" },
          user: {
            type: "object",
            required: ["id", "email", "name"],
            properties: {
              id: { type: "string" },
              email: { type: "string" },
              name: { type: ["string", "null"] },
            },
          },
        },
      },
      UnauthorizedResponse: {
        type: "object",
        required: ["message"],
        properties: {
          message: { type: "string" },
        },
      },
    },
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
  };
}

export function createOpenApiDocument() {
  return {
    openapi: "3.1.0",
    info: {
      title: "mrconfetti-core API",
      version: "0.1.0",
    },
    servers: [
      {
        url: "http://localhost:3000",
        description: "Local development server",
      },
    ],
    paths: {
      [healthRoute.path]: {
        [healthRoute.method]: createHealthOperation(),
      },
      [privateRoute.path]: {
        [privateRoute.method]: createPrivateOperation(),
      },
    },
    components: createComponents(),
  };
}

export const openApiDocument = createOpenApiDocument();
