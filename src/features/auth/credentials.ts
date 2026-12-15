// Client copy of the username/password rules. The JSON is shared with the edge functions and the
// SQL reserved list is checked against it in credentials.test.ts.
import rules from '../../../supabase/functions/_shared/username-rules.json';

export const USERNAME_MIN = rules.minLength;
export const USERNAME_MAX = rules.maxLength;
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_BYTES = 72;
export const SYNTHETIC_EMAIL_DOMAIN = 'pockethome.invalid';

const pattern = new RegExp(rules.pattern);
const reserved = new Set<string>(rules.reserved);

export const reservedUsernames: readonly string[] = rules.reserved;

export function normaliseUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Returns a message for the first problem, or null when the username can be registered. */
export function usernameProblem(raw: string): string | null {
  const username = normaliseUsername(raw);
  if (username.length < USERNAME_MIN) return `Use at least ${USERNAME_MIN} characters.`;
  if (username.length > USERNAME_MAX) return `Use at most ${USERNAME_MAX} characters.`;
  if (!pattern.test(username)) return 'Use only letters, numbers, dots and underscores.';
  if (username.startsWith('.') || username.endsWith('.') || username.includes('..')) {
    return "A username can't start or end with a dot or have two dots in a row.";
  }
  if (reserved.has(username)) return 'That username is reserved. Pick another one.';
  return null;
}

export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH)
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (utf8Length(password) > PASSWORD_MAX_BYTES) {
    return `That's too long: passwords are cut off after ${PASSWORD_MAX_BYTES} bytes.`;
  }
  return null;
}

export function emailProblem(raw: string): string | null {
  const email = raw.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return 'Enter an email address like name@example.com.';
  if (email.toLowerCase().endsWith(`@${SYNTHETIC_EMAIL_DOMAIN}`))
    return 'Use an address you can receive mail at.';
  return null;
}

export function isSyntheticEmail(email: string | null | undefined): boolean {
  return !email || email.toLowerCase().endsWith(`@${SYNTHETIC_EMAIL_DOMAIN}`);
}

/** "samuel@proton.me" -> "s•••••@proton.me", so the address isn't shown in full on screen. */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  if (!domain) return '•••';
  return `${local.slice(0, 1)}${'•'.repeat(Math.max(3, local.length - 1))}@${domain}`;
}

function utf8Length(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}
