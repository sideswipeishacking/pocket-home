import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { AppText, Button, InlineMessage, Screen, TextField } from '@/components';
import { AuthFlowError, confirmRecoveryEmail, startRecoveryEmailChange } from '@/features/auth/api';
import { emailProblem, maskEmail } from '@/features/auth/credentials';
import { setPendingRecoveryEmail, useAuthStore, useSession } from '@/features/auth/session-store';

type Step = 'enter' | 'code' | 'done';

type Start = { email: string; step: Step; send: boolean };

/** Where the screen starts: a just-signed-up address to send to, a change awaiting its code, or empty. */
function startingPoint(fromSignUp: string | null, pendingChange: string | undefined): Start {
  if (fromSignUp) return { email: fromSignUp, step: 'enter', send: true };
  if (pendingChange) return { email: pendingChange, step: 'code', send: false };
  return { email: '', step: 'enter', send: false };
}

export default function RecoveryEmail() {
  const session = useSession();
  const [start] = useState(() =>
    startingPoint(useAuthStore.getState().pendingRecoveryEmail, session?.user.new_email),
  );
  const [email, setEmail] = useState(start.email);
  const [code, setCode] = useState('');
  const [step, setStep] = useState<Step>(start.step);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const autoSent = useRef(false);

  const sendCode = async (address: string) => {
    const problem = emailProblem(address);
    setEmailError(problem);
    if (problem) return;
    setBusy(true);
    setError(null);
    try {
      await startRecoveryEmailChange(address);
      setStep('code');
    } catch (caught) {
      setError(
        caught instanceof AuthFlowError ? caught.message : 'Something went wrong. Try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  // Coming straight from sign-up: clear the hand-off (after render, not during it) and send the
  // code for the address typed there.
  useEffect(() => {
    if (!start.send || autoSent.current) return;
    autoSent.current = true;
    setPendingRecoveryEmail(null);
    void sendCode(start.email);
  }, [start]);

  const confirm = async () => {
    if (!/^\d{6,10}$/.test(code.trim())) {
      setError('Enter the code from the email: 6 digits.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await confirmRecoveryEmail(email, code);
      setStep('done');
    } catch (caught) {
      setError(
        caught instanceof AuthFlowError ? caught.message : 'Something went wrong. Try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen narrow edges={['left', 'right', 'bottom']} testID="recovery-email-screen">
      <AppText variant="body" tone="secondary">
        Pocket Home uses this address only to send password reset codes. It is saved after you
        confirm it with the code we email you.
      </AppText>
      {error ? <InlineMessage tone="danger" message={error} assertive /> : null}

      {step === 'enter' ? (
        <>
          <TextField
            testID="recovery-email-input"
            label="Email address"
            error={emailError}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            keyboardType="email-address"
            returnKeyType="send"
            onSubmitEditing={() => sendCode(email)}
          />
          <Button label="Send code" icon="mail" onPress={() => sendCode(email)} loading={busy} />
        </>
      ) : null}

      {step === 'code' ? (
        <>
          <InlineMessage
            tone="info"
            message={`We sent a 6-digit code to ${maskEmail(email.trim())}. It can take a minute; check spam too.`}
          />
          <TextField
            testID="recovery-code-input"
            label="Code from the email"
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={10}
            returnKeyType="done"
            onSubmitEditing={confirm}
          />
          <Button label="Confirm email" onPress={confirm} loading={busy} />
          <Button
            label="Use a different address"
            variant="ghost"
            onPress={() => {
              setStep('enter');
              setCode('');
              setError(null);
            }}
          />
        </>
      ) : null}

      {step === 'done' ? (
        <>
          <InlineMessage
            tone="success"
            title="Recovery email confirmed"
            message={`Password reset codes will go to ${maskEmail(email.trim())}.`}
          />
          <Button
            label="Done"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/today'))}
          />
        </>
      ) : null}

      {step !== 'done' ? (
        <Button
          label="Not now"
          variant="secondary"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/today'))}
        />
      ) : null}
    </Screen>
  );
}
