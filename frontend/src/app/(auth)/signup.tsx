import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Image,
  StyleSheet,
} from 'react-native';

import { colors } from '@/constants/colors';
import { useRouter } from 'expo-router';

export default function SignUp() {
  const router = useRouter();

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
          />

          <TextInput
            placeholder="Password"
            placeholderTextColor={colors.textLight}
            autoComplete="password"
            secureTextEntry
            autoCapitalize="none"
            style={styles.input}
          />

          <TextInput
            placeholder="Confirm Password"
            placeholderTextColor={colors.textLight}
            autoComplete="password"
            secureTextEntry
            autoCapitalize="none"
            style={styles.input}
          />
        </View>

        <TouchableOpacity style={styles.button}>
          <Text style={styles.buttonText}>Sign up</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => router.push('/(auth)/login')}>
          <Text style={styles.orText}>Already have an account? Log in</Text>
        </TouchableOpacity>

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
