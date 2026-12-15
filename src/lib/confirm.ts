import { Alert } from 'react-native';

type Options = {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
};

/** Ask before a consequential action. Resolves true when the person confirms. */
export function confirmAction({ title, message, confirmLabel, destructive }: Options) {
  return new Promise<boolean>((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        {
          text: confirmLabel,
          style: destructive ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
