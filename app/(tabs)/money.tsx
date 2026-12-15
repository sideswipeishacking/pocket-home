import { EmptyState, Screen } from '@/components';
import { TabHeader } from '@/components/TabHeader';

export default function Money() {
  return (
    <Screen testID="money-screen">
      <TabHeader title="Money" subtitle="Budgets, trips and receipts." />
      <EmptyState
        illustration="idle"
        title="No spending recorded"
        body="Budgets and spending appear once you confirm a receipt from your own photo or enter one by hand."
      />
    </Screen>
  );
}
