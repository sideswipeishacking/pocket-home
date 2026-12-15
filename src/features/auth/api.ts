import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from '@supabase/supabase-js';

import { requireSupabase } from '@/lib/supabase';

import { normaliseUsername } from './credentials';

export type AuthErrorCode =
  | 'invalid_request'
  | 'invalid_credentials'
  | 'invalid_username'
  | 'username_taken'
  | 'weak_password'
  | 'invalid_code'
  | 'signups_closed'
  | 'rate_limited'
  | 'unavailable'
  | 'network'
  | 'unknown';

export class AuthFlowError extends Error {
  constructor(
    readonly code: AuthErrorCode,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'AuthFlowError';
  }
}

const NETWORK_MESSAGE = "Can't reach the Pocket Home server. Check your connection and try again.";
const UNKNOWN_MESSAGE = 'Something went wrong. Try again.';

type SessionTokens = { access_token: string; refresh_token: string };
type ErrorPayload = { error?: { code?: string; message?: string; retryAfterSeconds?: number } };

const knownCodes = new Set<string>([
  'invalid_request',
  'invalid_credentials',
  'invalid_username',
  'username_taken',
  'weak_password',
  'invalid_code',
  'signups_closed',
  'rate_limited',
  'unavailable',
]);

/** Turn a function error into a message safe to show (server messages are written for users). */
export async function toAuthFlowError(error: unknown): Promise<AuthFlowError> {
  if (error instanceof FunctionsHttpError) {
    const payload = (await (error.context as Response)
      .json()
      .catch(() => null)) as ErrorPayload | null;
    const code = payload?.error?.code;
    if (code && knownCodes.has(code)) {
      return new AuthFlowError(
        code as AuthErrorCode,
        payload?.error?.message ?? UNKNOWN_MESSAGE,
        payload?.error?.retryAfterSeconds,
      );
    }
    return new AuthFlowError('unknown', UNKNOWN_MESSAGE);
  }
  if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) {
    return new AuthFlowError('network', NETWORK_MESSAGE);
  }
  return new AuthFlowError('unknown', UNKNOWN_MESSAGE);
}

async function callAuthFunction<T>(name: string, body: Record<string, string>): Promise<T> {
  const { data, error } = await requireSupabase().functions.invoke<T>(name, { body });
  if (error) throw await toAuthFlowError(error);
  if (data === null) throw new AuthFlowError('unknown', UNKNOWN_MESSAGE);
  return data;
}

async function adoptSession(session: SessionTokens): Promise<void> {
  const { error } = await requireSupabase().auth.setSession(session);
  if (error) throw new AuthFlowError('unknown', UNKNOWN_MESSAGE);
}

export async function signIn(username: string, password: string): Promise<void> {
  const { session } = await callAuthFunction<{ session: SessionTokens }>('auth-sign-in', {
    username: normaliseUsername(username),
    password,
  });
  await adoptSession(session);
}

export async function signUp(username: string, password: string): Promise<void> {
  const { session } = await callAuthFunction<{ session: SessionTokens }>('auth-sign-up', {
    username: normaliseUsername(username),
    password,
  });
  await adoptSession(session);
}

/** Sends a code to the new address. The account keeps its current address until confirmed. */
export async function startRecoveryEmailChange(email: string): Promise<void> {
  const { error } = await requireSupabase().auth.updateUser({ email: email.trim() });
  if (error) {
    if (error.status === 429) {
      throw new AuthFlowError(
        'rate_limited',
        'Too many emails sent. Wait a while before asking for another code.',
      );
    }
    if (error.code === 'email_exists') {
      throw new AuthFlowError(
        'invalid_request',
        'That address already belongs to another account.',
      );
    }
    throw new AuthFlowError('unknown', "Couldn't send the code. Check the address and try again.");
  }
}

export async function confirmRecoveryEmail(email: string, code: string): Promise<void> {
  const { error } = await requireSupabase().auth.verifyOtp({
    email: email.trim(),
    token: code.trim(),
    type: 'email_change',
  });
  if (error)
    throw new AuthFlowError(
      'invalid_code',
      'That code is wrong or has expired. Request a new one.',
    );
}

export async function requestPasswordReset(username: string): Promise<void> {
  await callAuthFunction<{ ok: true }>('auth-password-reset', {
    action: 'request',
    username: normaliseUsername(username),
  });
}

export async function completePasswordReset(
  username: string,
  code: string,
  password: string,
): Promise<void> {
  const { session } = await callAuthFunction<{ session: SessionTokens }>('auth-password-reset', {
    action: 'complete',
    username: normaliseUsername(username),
    code: code.trim(),
    password,
  });
  await adoptSession(session);
}

/** Signs out this device only. Other devices keep their sessions. */
export async function signOut(): Promise<void> {
  await requireSupabase().auth.signOut({ scope: 'local' });
}
