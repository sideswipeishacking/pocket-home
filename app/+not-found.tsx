import { router, Stack } from 'expo-router';

import { EmptyState, Screen } from '@/components';

export default function NotFound() {
  return (
    <Screen narrow>
      <Stack.Screen options={{ headerShown: false }} />
      <EmptyState
        illustration="no-results"
        title="Nothing here"
        body="This link doesn't lead to a Pocket Home screen."
        action={{ label: 'Go to start', onPress: () => router.replace('/') }}
      />
    </Screen>
  );
}
