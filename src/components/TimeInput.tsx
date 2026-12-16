import { useState } from 'react';

import { TextField } from './TextField';

const TIME = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/;

const normalise = (text: string): string | null => {
  const m = TIME.exec(text.trim());
  return m ? `${m[1]!.padStart(2, '0')}:${m[2]}` : null;
};

/**
 * "HH:MM" field ("6.30" and "6:30" become 06:30). A complete valid time is passed on as soon as
 * it is typed, so a Save tapped while the field still has focus gets it; half-typed text never is.
 */
export function TimeInput({
  label,
  value,
  onCommit,
  hint,
  testID,
}: {
  label: string;
  value: string;
  onCommit: (hhmm: string) => void;
  hint?: string;
  testID?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const text = draft ?? value.slice(0, 5);
  const commitText = () => {
    const hhmm = normalise(text);
    if (!hhmm) {
      setError('Use a time like 06:30');
      return;
    }
    setError(null);
    setDraft(null);
    if (hhmm !== value.slice(0, 5)) onCommit(hhmm);
  };
  const change = (next: string) => {
    setDraft(next);
    const hhmm = normalise(next);
    if (hhmm) {
      setError(null);
      if (hhmm !== value.slice(0, 5)) onCommit(hhmm);
    }
  };
  return (
    <TextField
      label={label}
      hint={hint}
      value={text}
      onChangeText={change}
      onBlur={commitText}
      onSubmitEditing={commitText}
      keyboardType="numbers-and-punctuation"
      error={error}
      maxLength={5}
      testID={testID}
    />
  );
}
