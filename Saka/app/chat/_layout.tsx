// app/chat/_layout.tsx
import { Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { usePresence } from '../../src/hooks/usePresence'; 
import OfflineStatusIndicator from '../../src/components/OfflineStatusIndicator';

export default function ChatLayout() {
  usePresence();
  return (
    <>
      <Stack>
        <Stack.Screen name="Chat" options={{ headerShown: false }} />
        <Stack.Screen name="Conversation" options={{ headerShown: false }} />
        <Stack.Screen name="GroupChat" options={{ headerShown: false }} />
      </Stack>
      <View pointerEvents="box-none" style={styles.offlineStatus}>
        <OfflineStatusIndicator />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  offlineStatus: {
    position: 'absolute',
    top: 10,
    right: 28,
    zIndex: 100,
  },
});