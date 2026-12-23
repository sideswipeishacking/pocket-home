/** One line under a task: what it needs, or what is missing; optionally a shopping-list button. */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Button } from '@/components';
import type { ChoreSupply } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import {
  addMissingToShopping,
  missingSupplies,
  missingText,
  supplyStatus,
} from '@/features/chores/supplies';
import { space } from '@/theme';

const TABLES = ['products', 'stock_items'] as const;

export function SuppliesLine({
  supplies,
  withButton = false,
}: {
  supplies: readonly ChoreSupply[];
  /** Show "Put on the shopping list" when something is missing. */
  withButton?: boolean;
}) {
  const status = useDbQuery(() => supplyStatus(supplies), TABLES, [supplies]);
  const [note, setNote] = useState<string | null>(null);
  if (status.length === 0) return null;
  const missing = missingSupplies(status);
  const names = status.map((s) => s.product?.name ?? 'Removed item');
  return (
    <View style={styles.block}>
      {missing.length > 0 ? (
        <AppText variant="caption" tone="danger" numberOfLines={2}>
          {`Missing: ${missingText(missing)}`}
        </AppText>
      ) : (
        <AppText variant="caption" tone="secondary" numberOfLines={2}>
          {`Needs: ${names.join(', ')}`}
        </AppText>
      )}
      {withButton && missing.length > 0 ? (
        <Button
          label="Put missing on the shopping list"
          icon="cart"
          variant="secondary"
          onPress={() => {
            const added = addMissingToShopping(supplies);
            setNote(added > 0 ? `Added ${added} to the shopping list.` : 'Already on the list.');
          }}
          testID="supplies-to-list"
        />
      ) : null}
      {note ? (
        <AppText variant="caption" tone="success">
          {note}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ block: { gap: space.xs } });
