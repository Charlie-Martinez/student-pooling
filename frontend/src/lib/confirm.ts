import { Alert, Platform } from 'react-native';

type ConfirmOptions = {
  title: string;
  message: string;
  confirmText: string; // the button that says yes, like "Log out"
};

// Asks "are you sure?" and resolves true if they said yes. The yes button is
// red, so use this for things that can't easily be undone.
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
