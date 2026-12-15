import { router } from 'expo-router';
import { useState } from 'react';

import { Button, InlineMessage, TextField } from '@/components';
import { AuthFlowError, completePasswordReset, requestPasswordReset } from '@/features/auth/api';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { passwordProblem, PASSWORD_MIN_LENGTH } from '@/features/auth/credentials';

type Step = 'request' | 'complete';

export default function ForgotPassword() {
  const [step, setStep] = useState<Step>('request');
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fail = (caught: unknown) => {
    setError(caught instanceof AuthFlowError ? caught.message : 'Something went wrong. Try again.');
    setBusy(false);
  };

  const sendCode = async () => {
    if (busy) return;
    if (!username.trim()) {
      setError('Enter your username.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await requestPasswordReset(username);
      setStep('complete');
      setBusy(false);
    } catch (caught) {
      fail(caught);
    }
  };

  const setNewPassword = async () => {
    if (busy) return;
    const problem = passwordProblem(password);
    setPasswordError(problem);
    if (!/^\d{6,10}$/.test(code.trim())) {
      setError('Enter the code from the email: 6 digits.');
      return;
    }
    if (problem) return;
    setBusy(true);
    setError(null);
    try {
      await completePasswordReset(username, code, password);
      // Signed in with the new password; the auth guard moves on to Today.
    } catch (caught) {
      fail(caught);
    }
  };

  return (
    <AuthLayout
      title="Reset password"
      subtitle="Pocket Home can only reset a password if the account has a confirmed recovery email.">
      {error ? (
        <InlineMessage tone="danger" message={error} assertive testID="reset-error" />
      ) : null}

      {step === 'request' ? (
        <>
          <InlineMessage
            tone="info"
            message="No recovery email on the account? Then the password can't be reset, and a new account starts empty. Add one in Settings while you can still sign in."
          />
          <TextField
            testID="reset-username"
            label="Username"
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            textContentType="username"
            returnKeyType="send"
            onSubmitEditing={sendCode}
          />
          <Button testID="reset-send" label="Send reset code" onPress={sendCode} loading={busy} />
        </>
      ) : (
        <>
          <InlineMessage
            tone="success"
            message="If this account has a confirmed recovery email, a 6-digit code is on its way. It can take a minute; check spam too."
          />
          <TextField
            testID="reset-code"
            label="Code from the email"
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={10}
          />
          <TextField
            testID="reset-password"
            label="New password"
            hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
            error={passwordError}
            value={password}
            onChangeText={setPassword}
            secret
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="go"
            onSubmitEditing={setNewPassword}
          />
          <Button
            testID="reset-submit"
            label="Set new password"
            onPress={setNewPassword}
            loading={busy}
          />
          <Button
            label="Send a new code"
            variant="ghost"
            onPress={() => {
              setStep('request');
              setCode('');
              setError(null);
            }}
          />
        </>
      )}
      <Button
        label="Back to sign in"
        variant="secondary"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/sign-in'))}
      />
    </AuthLayout>
  );
}
