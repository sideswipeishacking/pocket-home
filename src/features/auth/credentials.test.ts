/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  emailProblem,
  isSyntheticEmail,
  maskEmail,
  normaliseUsername,
  passwordProblem,
  reservedUsernames,
  usernameProblem,
} from './credentials';

describe('usernameProblem', () => {
  it.each(['sam', 'home_owner', 'a.b.c', 'x123456789012345678901_y'.slice(0, 24), 'Sam.Home'])(
    'accepts %s',
    (name) => {
      expect(usernameProblem(name)).toBeNull();
    },
  );

  it.each([
    ['ab', 'at least 3'],
    ['a'.repeat(25), 'at most 24'],
    ['has space', 'only letters'],
    ['emoji🏠', 'only letters'],
    ['dash-name', 'only letters'],
    ['.leading', 'dot'],
    ['trailing.', 'dot'],
    ['two..dots', 'dot'],
    ['admin', 'reserved'],
    ['PocketHome', 'reserved'],
  ])('rejects %s', (name, fragment) => {
    expect(usernameProblem(name)).toContain(fragment);
  });

  it('normalises case and surrounding space', () => {
    expect(normaliseUsername('  Sam.Home ')).toBe('sam.home');
  });
});

describe('passwordProblem', () => {
  it('requires 10 characters', () => {
    expect(passwordProblem('short')).toContain('10');
    expect(passwordProblem('long enough')).toBeNull();
  });

  it('rejects passwords bcrypt would truncate', () => {
    expect(passwordProblem('a'.repeat(72))).toBeNull();
    expect(passwordProblem('a'.repeat(73))).toContain('72 bytes');
    expect(passwordProblem('ä'.repeat(37))).toContain('72 bytes');
  });
});

describe('email helpers', () => {
  it('validates recovery addresses', () => {
    expect(emailProblem('name@example.com')).toBeNull();
    expect(emailProblem('not-an-email')).not.toBeNull();
    expect(emailProblem('sam@pockethome.invalid')).not.toBeNull();
  });

  it('detects the synthetic sign-in address', () => {
    expect(isSyntheticEmail('sam@pockethome.invalid')).toBe(true);
    expect(isSyntheticEmail('sam@example.com')).toBe(false);
    expect(isSyntheticEmail(undefined)).toBe(true);
  });

  it('masks addresses for display', () => {
    expect(maskEmail('samuel@proton.me')).toBe('s•••••@proton.me');
    expect(maskEmail('a@b.at')).toBe('a•••@b.at');
  });
});

describe('reserved names stay in sync with the database', () => {
  it('matches the list inserted by the auth migration', () => {
    const dir = join(__dirname, '../../../supabase/migrations');
    const file = readdirSync(dir).find((name) => name.endsWith('_auth_profiles.sql'));
    expect(file).toBeDefined();
    const sql = readFileSync(join(dir, file ?? ''), 'utf8');
    const block =
      /insert into public\.reserved_usernames \(username\) values([\s\S]*?);/.exec(sql)?.[1] ?? '';
    const fromSql = [...block.matchAll(/\('([^']+)'\)/g)].map((match) => match[1]).sort();
    expect(fromSql).toEqual([...reservedUsernames].sort());
  });
});
