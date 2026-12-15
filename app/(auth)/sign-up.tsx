import { router } from 'expo-router';
import { useRef, useState } from 'react';
import type { TextInputInstance } from 'react-native';

import { Button, InlineMessage, TextField } from '@/components';
import { AuthFlowError, signUp } from '@/features/auth/api';
import { AuthLayout } from '@/features/auth/AuthLayout';
import {
  emailProblem,
  passwordProblem,
  PASSWORD_MIN_LENGTH,
  usernameProblem,
} from '@/features/auth/credentials';
import { setPendingRecoveryEmail } from '@/features/auth/session-store';

type FieldErrors = { username?: string; password?: string; email?: string };

export default function SignUp() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);
  const emailRef = useRef<TextInputInstance>(null);

  const submit = async () => {
    if (busy) return;
    const errors: FieldErrors = {
      username: usernameProblem(username) ?? undefined,
      password: passwordProblem(password) ?? undefined,
      email: email.trim() ? (emailProblem(email) ?? undefined) : undefined,
    };
    setFieldErrors(errors);
    if (errors.username || errors.password || errors.email) {
      setError('Check the highlighted fields.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // The signed-in area opens the confirm-code screen for this address after sign-up.
      setPendingRecoveryEmail(email.trim() || null);
      await signUp(username, password);
    } catch (caught) {
      setPendingRecoveryEmail(null);
      if (caught instanceof AuthFlowError && caught.code === 'username_taken') {
        setFieldErrors({ username: caught.message });
        setError(null);
      } else if (caught instanceof AuthFlowError && caught.code === 'weak_password') {
        setFieldErrors({ password: caught.message });
        setError(null);
      } else {
        setError(
          caught instanceof AuthFlowError ? caught.message : 'Something went wrong. Try again.',
        );
      }
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Make a home" subtitle="Create your Pocket Home account.">
      {error ? (
        <InlineMessage tone="danger" message={error} assertive testID="sign-up-error" />
      ) : null}
      <TextField
        testID="sign-up-username"
        label="Username"
        hint="3–24 characters: letters, numbers, dots and underscores. You sign in with it."
        error={fieldErrors.username}
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username-new"
        textContentType="username"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <TextField
        ref={passwordRef}
        testID="sign-up-password"
        label="Password"
        hint={`At least ${PASSWORD_MIN_LENGTH} characters. A short sentence works well.`}
        error={fieldErrors.password}
        value={password}
        onChangeText={setPassword}
        secret
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        passwordRules={`minlength: ${PASSWORD_MIN_LENGTH};`}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => emailRef.current?.focus()}
      />
      <TextField
        ref={emailRef}
        testID="sign-up-email"
        label="Recovery email"
        optional
        hint="Only used to reset a forgotten password. Without one, a forgotten password can't be recovered."
        error={fieldErrors.email}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        keyboardType="email-address"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button testID="sign-up-submit" label="Create account" onPress={submit} loading={busy} />
      <Button
        label="Already have an account? Sign in"
        variant="secondary"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/sign-in'))}
      />
    </AuthLayout>
  );
}
