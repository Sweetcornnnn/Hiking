import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import ProfileCard from '../../components/chat/ProfileCard';
import { useThemeStore } from '../../theme/appTheme';

export default function UserProfileScreen() {
  const router = useRouter();
  const colors = useThemeStore((state) => state.colors);
  const params = useLocalSearchParams<{ userId?: string }>();
  const userId = Array.isArray(params.userId) ? params.userId[0] : params.userId;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['bottom']}>
      <ProfileCard
        userId={userId ?? null}
        visible
        fullScreen
        onClose={() => router.back()}
        onMessagePress={(profileUserId) =>
          router.push({ pathname: '/chat/Conversation', params: { userId: profileUserId } } as any)
        }
      />
    </SafeAreaView>
  );
}
