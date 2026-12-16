import { useLocalSearchParams } from 'expo-router';

import { ItemDetail } from '@/features/inventory/ui/ItemDetail';

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ItemDetail itemId={id} />;
}
