import type { ResolvedConfig } from "../types/config.js";

/** The session cookie's name. The `__Host-`/`__Secure-` prefixes make browsers enforce `Secure`. */
export function sessionCookieName({ cookies }: ResolvedConfig): string {
  const name = `${cookies.prefix}.session`;
  if (!cookies.secure) return name;
  return cookies.domain ? `__Secure-${name}` : `__Host-${name}`;
}

export function readCookie(headers: Headers, name: string): string | null {
  for (const part of (headers.get("cookie") ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

/** Builds a Set-Cookie value. A `maxAge` of 0 deletes the cookie. */
export function serializeSessionCookie(
  config: ResolvedConfig,
  value: string,
  maxAge: number,
): string {
  const { domain, secure, sameSite } = config.cookies;
  return [
    `${sessionCookieName(config)}=${value}`,
    "Path=/",
    `Max-Age=${Math.floor(maxAge)}`,
    "HttpOnly",
    `SameSite=${sameSite[0]!.toUpperCase()}${sameSite.slice(1)}`,
    ...(secure ? ["Secure"] : []),
    ...(domain ? [`Domain=${domain}`] : []),
  ].join("; ");
}
