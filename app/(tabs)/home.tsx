import { EmptyState, Screen } from '@/components';
import { TabHeader } from '@/components/TabHeader';

export default function Home() {
  return (
    <Screen testID="home-screen">
      <TabHeader title="Home" subtitle="Rooms, cabinets and shelves." />
      <EmptyState
        illustration="empty-inventory"
        title="No rooms yet"
        body="Rooms and storage spots you add will appear here as a pixel house you can tap into."
      />
    </Screen>
  );
}
