import type { ResolvedConfig } from "../types/config.js";

export function bearerToken(headers: Headers): string | null {
  return /^Bearer +(\S+)$/i.exec(headers.get("authorization") ?? "")?.[1] ?? null;
}

/** Whether a sign-in should return tokens rather than set a cookie. */
export function wantsTokens(config: ResolvedConfig, headers?: Headers): boolean {
  const { strategy } = config.session;
  return (
    strategy === "jwt" ||
    (strategy === "hybrid" && headers?.get("x-auth-mode")?.toLowerCase() === "token")
  );
}
