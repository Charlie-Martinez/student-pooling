import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/constants/colors';
import { useAuth } from '@/lib/auth-context';
import { useUser } from '@/lib/user-context';

/**
 * The form a new person fills in after signing up, before they see the tabs.
 * app/(tabs)/_layout.tsx shows this instead of the tabs while `useUser()` says
 * `needsProfile`. Saving it switches to the tabs by itself.
 */
export function CreateProfile() {
  const { firebaseUser, signOut } = useAuth();
  const { createProfile } = useUser();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [hasCar, setHasCar] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    // Same rules as validateUser in backend/src/handlers.go.
    if (!firstName.trim() || !lastName.trim() || !homeAddress.trim()) {
      setError('Fill in your name and home address.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      // On success the tabs layout swaps this form for the tabs by itself.
      await createProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        homeAddress: homeAddress.trim(),
        hasCar,
      });
    } catch (err) {
      console.log('Failed to create profile:', err);
      setError("Couldn't save your profile. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.container}>
      <KeyboardAvoidingView style={styles.container} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Create Profile</Text>

          <Text style={styles.subtitle}>
            Tell us a bit about yourself{'\n'}so we can find you rides!
          </Text>

          {firebaseUser?.email ? (
            <Text style={styles.signedInAs}>Signed in as {firebaseUser.email}</Text>
          ) : null}

          <View style={styles.form}>
            <TextInput
              placeholder="First name"
              placeholderTextColor={colors.textLight}
              autoComplete="given-name"
              autoCapitalize="words"
              style={styles.input}
              value={firstName}
              onChangeText={setFirstName}
            />

            <TextInput
              placeholder="Last name"
              placeholderTextColor={colors.textLight}
              autoComplete="family-name"
              autoCapitalize="words"
              style={styles.input}
              value={lastName}
              onChangeText={setLastName}
            />

            <TextInput
              placeholder="Home address"
              placeholderTextColor={colors.textLight}
              autoComplete="street-address"
              autoCapitalize="words"
              style={styles.input}
              value={homeAddress}
              onChangeText={setHomeAddress}
            />

            <View style={styles.switchRow}>
              <View style={styles.switchText}>
                <Text style={styles.switchLabel}>I have a car</Text>
                <Text style={styles.switchHint}>
                  {hasCar ? "You'll be able to offer rides." : "You'll be looking for rides."}
                </Text>
              </View>
              <Switch
                value={hasCar}
                onValueChange={setHasCar}
                trackColor={{ false: colors.border, true: colors.green }}
                thumbColor={colors.white}
              />
            </View>
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <TouchableOpacity
            style={[styles.button, submitting && styles.buttonDisabled]}
            onPress={handleSubmit}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.buttonText}>Save profile</Text>
            )}
          </TouchableOpacity>

          {/* In case someone signed up with the wrong email. */}
          <TouchableOpacity onPress={() => signOut()} disabled={submitting}>
            <Text style={styles.linkText}>Not you? Log out</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: 20,
    alignItems: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.green,
    marginBottom: 20,
  },
  subtitle: {
    fontWeight: 'bold',
    fontSize: 20,
    marginBottom: 12,
    textAlign: 'center',
  },
  signedInAs: {
    fontSize: 14,
    color: colors.textLight,
    marginBottom: 30,
  },
  form: {
    width: '100%',
  },
  input: {
    backgroundColor: colors.greenTint,
    padding: 20,
    borderRadius: 10,
    marginBottom: 20,
    fontSize: 17,
    borderColor: colors.border,
    borderWidth: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.greenTint,
    padding: 20,
    borderRadius: 10,
    marginBottom: 20,
    borderColor: colors.border,
    borderWidth: 1,
  },
  switchText: {
    flex: 1,
    gap: 2,
  },
  switchLabel: {
    fontSize: 17,
    color: colors.text,
  },
  switchHint: {
    fontSize: 13,
    color: colors.textLight,
  },
  button: {
    width: '100%',
    backgroundColor: colors.green,
    padding: 20,
    borderRadius: 10,
    marginBottom: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: colors.white,
    fontWeight: 'bold',
    fontSize: 17,
  },
  errorText: {
    color: colors.red,
    fontSize: 15,
    marginBottom: 20,
    textAlign: 'center',
  },
  linkText: {
    fontSize: 17,
    color: colors.textLight,
  },
});
