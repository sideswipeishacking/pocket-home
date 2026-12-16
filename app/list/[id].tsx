import { Stack, useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components';
import { useDbQuery } from '@/db/useDbQuery';
import { queryList } from '@/features/shopping/repo';
import { ListDetail } from '@/features/shopping/ui/ListDetail';

export default function ListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const title = useDbQuery(() => queryList(id)?.title ?? 'List', ['shopping_lists'], [id]);
  return (
    <Screen edges={['left', 'right', 'bottom']} narrow testID="list-screen">
      <Stack.Screen options={{ title }} />
      <ListDetail listId={id} />
    </Screen>
  );
}
