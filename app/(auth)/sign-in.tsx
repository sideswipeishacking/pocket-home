import { router } from 'expo-router';
import { useRef, useState } from 'react';
import type { TextInputInstance } from 'react-native';

import { Button, InlineMessage, TextField } from '@/components';
import { AuthFlowError, signIn } from '@/features/auth/api';
import { AuthLayout } from '@/features/auth/AuthLayout';

export default function SignIn() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);

  const submit = async () => {
    if (busy) return;
    if (!username.trim() || !password) {
      setError('Enter your username and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn(username, password);
      // The auth guard swaps to the signed-in screens when the session arrives.
    } catch (caught) {
      setError(
        caught instanceof AuthFlowError ? caught.message : 'Something went wrong. Try again.',
      );
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Welcome home" subtitle="Sign in with your Pocket Home username.">
      {error ? (
        <InlineMessage tone="danger" message={error} assertive testID="sign-in-error" />
      ) : null}
      <TextField
        testID="sign-in-username"
        label="Username"
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <TextField
        ref={passwordRef}
        testID="sign-in-password"
        label="Password"
        value={password}
        onChangeText={setPassword}
        secret
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button testID="sign-in-submit" label="Sign in" onPress={submit} loading={busy} />
      <Button
        label="Forgot password?"
        variant="ghost"
        onPress={() => router.push('/forgot-password')}
      />
      <Button
        label="New here? Create an account"
        variant="secondary"
        onPress={() => router.push('/sign-up')}
      />
    </AuthLayout>
  );
}
