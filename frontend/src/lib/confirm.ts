import { Alert, Platform } from 'react-native';

type ConfirmOptions = {
  /** Shown on phones. The web version's box only shows the message. */
  title: string;
  message: string;
  /** The button that says yes, like "Log out". */
  confirmText: string;
};

/**
 * Asks "are you sure?" and resolves `true` if they said yes. The yes button is
 * red, so use this for things that can't easily be undone.
 *
 * Uses the phone's alert box, or the browser's own confirm box on the web
 * version, where React Native's Alert does nothing.
 *
 * @example
 * if (await confirmAction({ title: 'Log out', message: 'Are you sure?', confirmText: 'Log out' })) {
 *   await signOut();
 * }
 */
export function confirmAction({ title, message, confirmText }: ConfirmOptions): Promise<boolean> {
  // Alert does nothing on the web version, so use the browser's own box there.
  if (Platform.OS === 'web') {
    return Promise.resolve(window.confirm(message));
  }

  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: confirmText, style: 'destructive', onPress: () => resolve(true) },
      ],
      // Android lets people tap outside the box to close it, which counts as no.
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
}
