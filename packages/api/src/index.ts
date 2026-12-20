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
  deactivateStaffMemberRoute,
  DeactivateStaffMemberResponseSchema,
  StaffCapabilitySchema,
  StaffErrorResponseSchema,
  StaffProfileResponseSchema,
  StaffRoleSchema,
  staffProfileRoute,
} from "./contracts/staff";
export type {
  DeactivateStaffMemberResponse,
  DeactivateStaffMemberRoute,
  StaffCapability,
  StaffErrorResponse,
  StaffProfileResponse,
  StaffProfileRoute,
  StaffRole,
} from "./contracts/staff";

export {
  createOpenApiDocument,
  openApiDocument,
} from "./document";
