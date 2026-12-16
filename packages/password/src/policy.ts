import { AuthError } from "@yourscope/auth-core";
import type { Awaitable } from "@yourscope/auth-core";

/** Rules for new passwords. */
export interface PasswordPolicy {
  /** Default: 8. */
  minLength?: number;
  /** Default: 128. */
  maxLength?: number;
  requireUppercase?: boolean;
  requireLowercase?: boolean;
  requireNumber?: boolean;
  requireSymbol?: boolean;
  /** Extra check, such as a breached-password lookup. Return a message to reject. */
  validate?(password: string): Awaitable<string | null | undefined>;
}

/** Throws `WEAK_PASSWORD`, listing every unmet rule in `details.requirements`. */
export async function checkPolicy(password: string, policy: PasswordPolicy): Promise<void> {
  const { minLength = 8, maxLength = 128 } = policy;
  const length = [...password].length;
  const unmet: string[] = [];
  if (length < minLength) unmet.push(`Use at least ${minLength} characters.`);
  if (length > maxLength) unmet.push(`Use at most ${maxLength} characters.`);
  if (policy.requireUppercase && !/\p{Lu}/u.test(password)) unmet.push("Add an uppercase letter.");
  if (policy.requireLowercase && !/\p{Ll}/u.test(password)) unmet.push("Add a lowercase letter.");
  if (policy.requireNumber && !/\p{N}/u.test(password)) unmet.push("Add a number.");
  if (policy.requireSymbol && !/[^\p{L}\p{N}\s]/u.test(password)) unmet.push("Add a symbol.");
  if (unmet.length === 0) {
    const message = await policy.validate?.(password);
    if (message) unmet.push(message);
  }
  if (unmet.length > 0) throw new AuthError("WEAK_PASSWORD", undefined, { requirements: unmet });
}
