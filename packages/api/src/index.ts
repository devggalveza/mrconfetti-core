export {
  healthRoute,
  HealthResponseSchema,
} from "./contracts/system";
export type {
  HealthResponse,
  HealthRoute,
} from "./contracts/system";

export {
  privateRoute,
  PrivateDataResponseSchema,
  UnauthorizedResponseSchema,
} from "./contracts/private";
export type {
  PrivateDataResponse,
  PrivateRoute,
  UnauthorizedResponse,
} from "./contracts/private";

export {
  createOpenApiDocument,
  openApiDocument,
} from "./document";
