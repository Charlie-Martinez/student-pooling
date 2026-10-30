import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  // Image, (for the Google button below)
  StyleSheet,
} from 'react-native';

import { colors } from '@/constants/colors';
import { getAuthErrorMessage, isSchoolEmail, useAuth } from '@/lib/auth-context';
import { useRouter } from 'expo-router';
import { useState } from 'react';

/**
 * Makes an account with a school email and password. Firebase logs the new
 * account in right away, and app/(tabs)/_layout.tsx then asks for their
 * profile.
 */
export default function SignUp() {
  const router = useRouter();
  const { signUp } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSignUp() {
    if (!email.trim() || !password || !confirmPassword) {
      setError('Fill in every field.');
      return;
    }
    if (!isSchoolEmail(email)) {
      setError('Use your charlotte.edu or uncc.edu email.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      // Firebase logs the new account in right away, so app/_layout.tsx
      // moves to the tabs by itself.
      await signUp(email, password);
    } catch (err) {
      setError(getAuthErrorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Create Account</Text>

        <Text style={styles.subtitle}>
          Make your account{'\n'}to get started!
        </Text>

        <View style={styles.form}>
          <TextInput
            placeholder="Student@charlotte.edu"
            placeholderTextColor={colors.textLight}
            keyboardType="email-address"
            autoComplete="email"
            autoCapitalize="none"
            style={styles.input}
            value={email}
            onChangeText={setEmail}
          />

          <TextInput
            placeholder="Password"
            placeholderTextColor={colors.textLight}
            autoComplete="new-password"
            secureTextEntry
            autoCapitalize="none"
            style={styles.input}
            value={password}
            onChangeText={setPassword}
          />

          <TextInput
            placeholder="Confirm Password"
            placeholderTextColor={colors.textLight}
            autoComplete="new-password"
            secureTextEntry
            autoCapitalize="none"
            style={styles.input}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            onSubmitEditing={handleSignUp}
          />
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <TouchableOpacity
          style={[styles.button, submitting && styles.buttonDisabled]}
          onPress={handleSignUp}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text style={styles.buttonText}>Sign up</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity onPress={() => router.push('/(auth)/login')}>
          <Text style={styles.orText}>Already have an account? Log in</Text>
        </TouchableOpacity>

        {/* Hiding Google sign up until it's finished, if we get around to figuring it out.

        <Text style={styles.orText}>or</Text>

        <TouchableOpacity style={styles.googleButton}>
          <View style={styles.alternativeSignOnContainer}>
            <Image
              source={require('../../../assets/images/googleLogo.png')}
              style={styles.icon}
              resizeMode="contain"
            />
            <Text style={styles.googleText}>Sign up with Google</Text>
          </View>
        </TouchableOpacity>
        */}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    backgroundColor: colors.background,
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
    marginBottom: 50,
    textAlign: 'center',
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
  errorText: {
    color: colors.red,
    fontSize: 15,
    marginBottom: 20,
    textAlign: 'center',
  },
  buttonText: {
    color: colors.white,
    fontWeight: 'bold',
    fontSize: 17,
  },
  orText: {
    fontSize: 17,
    marginBottom: 20,
  },
  googleButton: {
    width: '100%',
  },
  alternativeSignOnContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  icon: {
    width: 25,
    height: 25,
  },
  googleText: {
    fontSize: 17,
  },
});
