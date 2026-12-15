import { EmptyState, Screen } from '@/components';
import { TabHeader } from '@/components/TabHeader';

export default function Shop() {
  return (
    <Screen testID="shop-screen">
      <TabHeader title="Shop" subtitle="Shopping lists and trips." />
      <EmptyState
        illustration="empty-list"
        title="No shopping lists yet"
        body="Lists you make, grouped by shop, will appear here."
      />
    </Screen>
  );
}
