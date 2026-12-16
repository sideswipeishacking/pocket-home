import { useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components';
import { ReceiptReview } from '@/features/receipts/ui/ReceiptReview';

export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen edges={['left', 'right', 'bottom']} testID="receipt-screen">
      <ReceiptReview receiptId={id} />
    </Screen>
  );
}
