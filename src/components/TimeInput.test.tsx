import { fireEvent, render, screen } from '@testing-library/react-native';

import { TimeInput } from './TimeInput';

describe('TimeInput', () => {
  it('passes on only complete times, normalised, and never half-typed text', async () => {
    const onCommit = jest.fn();
    await render(<TimeInput label="Time" value="10:00" onCommit={onCommit} testID="time" />);
    const field = screen.getByTestId('time');

    await fireEvent.changeText(field, '10:0');
    await fireEvent.changeText(field, '1');
    await fireEvent.changeText(field, '19:3');
    expect(onCommit).not.toHaveBeenCalled();

    await fireEvent.changeText(field, '19:30');
    expect(onCommit).toHaveBeenLastCalledWith('19:30');

    await fireEvent.changeText(field, '6.30');
    expect(onCommit).toHaveBeenLastCalledWith('06:30');
  });

  it('shows an error on blur for text that is not a time, and keeps the old value', async () => {
    const onCommit = jest.fn();
    await render(<TimeInput label="Time" value="10:00" onCommit={onCommit} testID="time" />);
    const field = screen.getByTestId('time');

    await fireEvent.changeText(field, '25:00');
    await fireEvent(field, 'blur');
    // Shown under the field and read out with it.
    expect(screen.getByText('Use a time like 06:30', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('time').props.accessibilityHint).toBe('Error: Use a time like 06:30');
    expect(onCommit).not.toHaveBeenCalled();
  });
});
