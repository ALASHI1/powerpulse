/** Errors that map to structured API responses. Anything else becomes a 500 with no details leaked. */
export type ApiErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_FAILED"
  | "CLAIM_INVALID"
  | "CLAIM_EXPIRED"
  | "CLAIM_ALREADY_USED"
  | "DEVICE_ALREADY_CLAIMED"
  | "ROUTE_NOT_FOUND";

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  ROUTE_NOT_FOUND: 404,
  VALIDATION_FAILED: 400,
  CLAIM_INVALID: 400,
  CLAIM_EXPIRED: 410,
  CLAIM_ALREADY_USED: 409,
  DEVICE_ALREADY_CLAIMED: 409,
};

export class ApiError extends Error {
  readonly status: number;

  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = STATUS_BY_CODE[code];
  }
}
