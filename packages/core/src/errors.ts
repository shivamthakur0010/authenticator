const DEFAULTS = {
  BAD_REQUEST: [400, "The request is invalid."],
  VALIDATION_ERROR: [400, "Some fields are invalid."],
  INVALID_TOKEN: [400, "This link or code is invalid or has expired."],
  WEAK_PASSWORD: [400, "The password does not meet the requirements."],
  UNAUTHORIZED: [401, "You need to sign in."],
  INVALID_CREDENTIALS: [401, "The sign-in details are incorrect."],
  INVALID_REFRESH_TOKEN: [401, "The refresh token is invalid or has expired."],
  REFRESH_TOKEN_REUSED: [401, "The refresh token was already used, so the session was ended."],
  EMAIL_NOT_VERIFIED: [403, "Verify your email address before signing in."],
  CSRF_REJECTED: [403, "The request came from an origin that is not trusted."],
  FORBIDDEN: [403, "You are not allowed to do this."],
  NOT_FOUND: [404, "Not found."],
  METHOD_NOT_ALLOWED: [405, "This method is not allowed."],
  CONFLICT: [409, "This already exists."],
  EMAIL_TAKEN: [409, "This email address is already registered."],
  USERNAME_TAKEN: [409, "This username is already taken."],
  REFRESH_CONFLICT: [409, "The token was just refreshed by another request. Use the newest one."],
  PAYLOAD_TOO_LARGE: [413, "The request body is too large."],
  UNSUPPORTED_MEDIA_TYPE: [415, "Send the body as application/json."],
  RATE_LIMITED: [429, "Too many requests. Try again later."],
  CONFIG_ERROR: [500, "The authentication library is not configured correctly."],
  INTERNAL_ERROR: [500, "Something went wrong."],
  EMAIL_NOT_CONFIGURED: [501, "No email sender is configured."],
} as const satisfies Record<string, readonly [number, string]>;

/** Stable, machine-readable error codes. */
export type AuthErrorCode = keyof typeof DEFAULTS;

/** An expected failure. Its message is safe to show to users. */
export class AuthError extends Error {
  override readonly name = "AuthError";
  readonly code: AuthErrorCode;
  readonly status: number;
  /** Extra information, such as which fields are invalid. */
  readonly details?: unknown;

  constructor(code: AuthErrorCode, message?: string, details?: unknown) {
    super(message ?? DEFAULTS[code][1]);
    this.code = code;
    this.status = DEFAULTS[code][0];
    this.details = details;
  }

  toJSON(): { error: { code: AuthErrorCode; message: string; details?: unknown } } {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details === undefined ? {} : { details: this.details }),
      },
    };
  }
}

/** Recognises an `AuthError`, even one from another copy of the package. */
export function isAuthError(error: unknown): error is AuthError {
  return (
    error instanceof AuthError ||
    (error instanceof Error && error.name === "AuthError" && "code" in error && "toJSON" in error)
  );
}
