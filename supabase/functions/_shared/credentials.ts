// Username and password rules. The client uses the same JSON (src/features/auth/username.ts).
import rules from './username-rules.json' with { type: 'json' };

export const SYNTHETIC_EMAIL_DOMAIN = 'pockethome.invalid';
export const PASSWORD_MIN_LENGTH = 10;
/** bcrypt ignores bytes past 72, so longer passwords would silently be truncated. */
export const PASSWORD_MAX_BYTES = 72;

const pattern = new RegExp(rules.pattern);
const reserved = new Set<string>(rules.reserved);

export function normaliseUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export type UsernameProblem = 'format' | 'dots' | 'reserved';

export function usernameProblem(username: string): UsernameProblem | null {
  if (!pattern.test(username)) return 'format';
  if (username.startsWith('.') || username.endsWith('.') || username.includes('..')) return 'dots';
  if (reserved.has(username)) return 'reserved';
  return null;
}

export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return `Use at most ${PASSWORD_MAX_BYTES} bytes (about ${PASSWORD_MAX_BYTES} plain letters).`;
  }
  return null;
}

export function syntheticEmail(username: string): string {
  return `${username}@${SYNTHETIC_EMAIL_DOMAIN}`;
}

export function isSyntheticEmail(email: string): boolean {
  return email.toLowerCase().endsWith(`@${SYNTHETIC_EMAIL_DOMAIN}`);
}
