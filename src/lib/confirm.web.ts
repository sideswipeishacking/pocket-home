type Options = {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
};

/** Web preview only: react-native-web's Alert.alert does nothing, so use the browser dialog. */
export function confirmAction({ title, message }: Options): Promise<boolean> {
  return Promise.resolve(window.confirm(`${title}\n\n${message}`));
}
