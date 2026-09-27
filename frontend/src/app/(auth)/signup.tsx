import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';

export default function SignUp() {
  const router = useRouter();

  return (
    <SafeAreaView>
      <View>
        <Text>Sign up</Text>
      </View>
    </SafeAreaView>
  );
}
