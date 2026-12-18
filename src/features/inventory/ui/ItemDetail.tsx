/** Item detail: one product at one place, with the four stock actions. */
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  InlineMessage,
  ListRow,
  PixelIcon,
  ProgressBar,
  Screen,
  SectionHeader,
  Sheet,
  StateBadge,
  Stepper,
  Tag,
  ToggleRow,
} from '@/components';
import { useDbQuery } from '@/db/useDbQuery';
import {
  emptyExtra,
  extraFromProduct,
  productValues,
  type ProductExtra,
} from '@/features/food/product-info';
import { ProductInfoCard } from '@/features/food/ui/ProductInfoCard';
import { ProductInfoForm } from '@/features/food/ui/ProductInfoForm';
import { UsePanel } from '@/features/food/ui/UsePanel';
import { parsePackSize } from '@/features/food/units';
import { categoryFor, type CategoryKey } from '@/features/inventory/categories';
import { forecast, forecastText } from '@/features/inventory/forecast';
import { useFeatures } from '@/features/modules/useFeatures';
import {
  breadcrumb,
  correctStock,
  deleteItem,
  moveItem,
  queryEvents,
  queryItem,
  queryItems,
  recordAction,
  setOpenFraction,
  updateProduct,
} from '@/features/inventory/repo';
import { formatAmount, fractionText, quantityText } from '@/features/inventory/stock-state';
import { addProductToDefaultList } from '@/features/shopping/repo';
import { confirmAction } from '@/lib/confirm';
import { useLayout } from '@/lib/useLayout';
import { SpriteView } from '@/sprites';
import { spriteFieldsFor } from '@/sprites/product-sprite';
import { colors, space } from '@/theme';

import { LocationPicker } from './LocationPicker';
import { ProductForm, type ProductFields } from './ProductForm';

const reasonText: Record<string, string> = {
  used: 'Used',
  opened: 'Opened a pack',
  adjust_open: 'Open pack adjusted',
  correction: 'Count corrected',
  purchase: 'Bought',
  stocktake: 'Counted',
  move_in: 'Moved here',
};

type Panel = null | 'move' | 'correct' | 'open' | 'min' | 'edit' | 'use';

export function ItemDetail({ itemId }: { itemId: string }) {
  const { isTabletLayout } = useLayout();
  const shopOn = useFeatures().on.shop;
  const [panel, setPanel] = useState<Panel>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'warning'; text: string } | null>(
    null,
  );
  const data = useDbQuery(
    () => {
      const row = queryItem(itemId);
      if (!row) return null;
      const siblings = queryItems().filter((r) => r.product.id === row.product.id);
      const events = queryEvents(siblings.map((s) => s.item.id));
      const onHand = siblings.reduce(
        (s, r) => s + (r.item.state === 'unknown' ? 0 : r.item.unopened + r.item.open_fraction),
        0,
      );
      return { row, siblings, events, estimate: forecast(events, onHand, new Date()) };
    },
    ['stock_items', 'products', 'locations', 'stock_events'],
    [itemId],
  );

  const [draftUnopened, setDraftUnopened] = useState(0);
  const [draftOpen, setDraftOpen] = useState(0);
  const [draftMin, setDraftMin] = useState(0);
  const [fields, setFields] = useState<ProductFields | null>(null);
  const [extra, setExtra] = useState<ProductExtra>(emptyExtra);

  if (!data) {
    return (
      <Screen edges={['left', 'right', 'bottom']}>
        <EmptyState
          illustration="no-results"
          title="Item not found"
          body="It may have been moved, merged or removed."
          action={{ label: 'Back to Home', onPress: () => router.replace('/home') }}
        />
      </Screen>
    );
  }
  const { row, siblings, events, estimate } = data;
  const { item, product, location } = row;
  const counted = item.state !== 'unknown';

  const act = (action: 'used' | 'opened') => {
    const ok = recordAction(item.id, action);
    setMessage(
      ok
        ? {
            tone: 'success',
            text: action === 'used' ? 'Recorded: used one.' : 'Recorded: opened a new pack.',
          }
        : {
            tone: 'warning',
            text:
              action === 'used'
                ? 'Nothing recorded here to use. Correct the stock if the count is wrong.'
                : 'No unopened pack recorded here to open.',
          },
    );
  };

  const openPanel = (p: Panel) => {
    setDraftUnopened(item.unopened);
    setDraftOpen(item.open_fraction);
    setDraftMin(product.min_unopened ?? 0);
    setFields({
      name: product.name,
      brand: product.brand ?? '',
      packSize: product.pack_size ?? '',
      category: categoryFor(product.category).key as CategoryKey,
      barcode: product.barcode ?? '',
    });
    setExtra(extraFromProduct(product));
    setPanel(p);
  };

  const hero = (
    <Card>
      <View style={styles.hero}>
        <SpriteView
          product={product}
          size={isTabletLayout ? 160 : 112}
          label={`Pixel picture of ${product.name}`}
        />
        <View style={styles.flex}>
          <AppText variant="title" numberOfLines={3} testID="item-name">
            {product.name}
          </AppText>
          <AppText tone="secondary">
            {[product.brand, product.pack_size, categoryFor(product.category).label]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
          <StateBadge state={item.state} />
          {product.needs_review ? <Tag label="Review later" tone="planning" /> : null}
        </View>
      </View>
      <AppText variant="heading" testID="item-quantity">
        {counted ? quantityText(item.unopened, item.open_fraction) : 'Not counted yet'}
      </AppText>
      {item.open_fraction > 0 || counted ? (
        <View style={styles.gapSm}>
          <AppText variant="caption" tone="secondary">
            Open pack:{' '}
            {item.open_fraction > 0 ? `${fractionText(item.open_fraction)} left` : 'none open'}
          </AppText>
          <ProgressBar
            value={item.open_fraction}
            label="Open pack"
            valueText={
              item.open_fraction > 0 ? `${fractionText(item.open_fraction)} left` : 'None open'
            }
            colour={colors.accent.cyan}
          />
          {item.open_fraction > 0 ? (
            <Button
              label="Adjust open pack"
              variant="ghost"
              fullWidth={false}
              onPress={() => openPanel('open')}
              testID="item-adjust-open"
            />
          ) : null}
        </View>
      ) : null}
      <View style={styles.row}>
        <PixelIcon name="map" size={18} color={colors.accent.mint} />
        <AppText
          style={styles.flex}
          accessibilityLabel={`Kept at ${breadcrumb(location).join(', ')}`}>
          {breadcrumb(location).join(' › ')}
        </AppText>
      </View>
    </Card>
  );

  const actions = (
    <View style={styles.gapSm}>
      <Button
        label="Use some"
        icon="scan"
        onPress={() => openPanel('use')}
        accessibilityHint="Pick how much you used: a part of a pack or whole packs"
        testID="item-use-some"
      />
      <View style={styles.grid}>
        <View style={styles.cell}>
          <Button
            label="Used one"
            icon="minus"
            onPress={() => act('used')}
            disabled={!counted}
            testID="item-used"
          />
        </View>
        <View style={styles.cell}>
          <Button
            label="Opened"
            icon="box"
            variant="secondary"
            onPress={() => act('opened')}
            disabled={!counted || item.unopened < 1}
            testID="item-opened"
          />
        </View>
        <View style={styles.cell}>
          <Button
            label="Move"
            icon="move"
            variant="secondary"
            onPress={() => openPanel('move')}
            testID="item-move"
          />
        </View>
        <View style={styles.cell}>
          <Button
            label={counted ? 'Correct stock' : 'Count now'}
            icon="edit"
            variant={counted ? 'secondary' : 'primary'}
            onPress={() => openPanel('correct')}
            testID="item-correct"
          />
        </View>
      </View>
      {/* Below the buttons, so it never shifts them under a second tap. */}
      {message ? <InlineMessage tone={message.tone} message={message.text} assertive /> : null}
      {!counted ? (
        <InlineMessage
          tone="info"
          message="This item has no count yet, so it won't trigger alerts until you count it."
        />
      ) : null}
    </View>
  );

  const details = (
    <Card>
      <ListRow
        title="Minimum stock"
        subtitle={
          product.min_unopened === null
            ? 'No minimum: no below-minimum alert'
            : `Alert below ${formatAmount(product.min_unopened)} unopened`
        }
        leading={<PixelIcon name="bell" size={20} color={colors.accent.peach} />}
        onPress={() => openPanel('min')}
        testID="item-min"
      />
      <ToggleRow
        label="Important"
        description="Also alert when low or out, and when the estimate says it runs out within 7 days."
        value={product.is_important}
        onChange={(is_important) => updateProduct(product.id, { is_important })}
        testID="item-important"
      />
      <View style={styles.gapSm}>
        <View style={styles.row}>
          <AppText variant="bodyStrong" style={styles.flex}>
            Run-out estimate
          </AppText>
          <Tag label="Estimate" tone="info" />
        </View>
        <AppText tone="secondary">{forecastText(estimate)}</AppText>
      </View>
      {siblings.length > 1 ? (
        <AppText variant="caption" tone="secondary">
          Also kept at:{' '}
          {siblings
            .filter((s) => s.item.id !== item.id)
            .map((s) => breadcrumb(s.location).join(' › '))
            .join('; ')}
        </AppText>
      ) : null}
    </Card>
  );

  const more = (
    <>
      <View style={styles.grid}>
        {shopOn ? (
          <View style={styles.cell}>
            <Button
              label="Add to list"
              icon="cart"
              variant="secondary"
              onPress={() => {
                const { added } = addProductToDefaultList(product.id);
                setMessage({
                  tone: 'success',
                  text: added
                    ? 'Added to your shopping list. Stock is unchanged.'
                    : 'Already on your shopping list.',
                });
              }}
              testID="item-add-to-list"
            />
          </View>
        ) : null}
        <View style={styles.cell}>
          <Button
            label="Edit details"
            icon="edit"
            variant="secondary"
            onPress={() => openPanel('edit')}
          />
        </View>
      </View>
      <SectionHeader title="History" icon="clock" iconColour={colors.accent.lilac} />
      {events.length === 0 ? (
        <AppText tone="secondary">No changes recorded yet.</AppText>
      ) : (
        events.slice(0, 12).map((e) => {
          const delta = e.delta_unopened + e.delta_open;
          return (
            <ListRow
              key={e.id}
              title={reasonText[e.reason] ?? e.reason}
              subtitle={new Date(e.occurred_at).toLocaleString()}
              trailing={
                <AppText
                  tone={
                    delta < 0 ? 'warning' : 'success'
                  }>{`${delta > 0 ? '+' : ''}${formatAmount(Math.round(delta * 100) / 100)}`}</AppText>
              }
            />
          );
        })
      )}
      <Button
        label="Remove from this place"
        icon="trash"
        variant="ghost"
        onPress={async () => {
          const ok = await confirmAction({
            title: `Remove ${product.name}?`,
            message: `This removes it from ${breadcrumb(location).join(' › ')}. The product and its other places stay.`,
            confirmLabel: 'Remove',
            destructive: true,
          });
          if (ok) {
            deleteItem(item.id);
            router.back();
          }
        }}
      />
    </>
  );

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="item-screen">
      <Stack.Screen options={{ title: product.name }} />
      {isTabletLayout ? (
        <View style={styles.columns}>
          <View style={styles.col}>
            {hero}
            {actions}
          </View>
          <View style={styles.col}>
            <ProductInfoCard product={product} />
            {details}
            {more}
          </View>
        </View>
      ) : (
        <>
          {hero}
          {actions}
          <ProductInfoCard product={product} />
          {details}
          {more}
        </>
      )}

      <LocationPicker
        visible={panel === 'move'}
        title={`Move ${product.name} to…`}
        selectedId={item.location_id}
        onClose={() => setPanel(null)}
        onSelect={(loc) => {
          setPanel(null);
          moveItem(item.id, loc.id);
          if (!queryItem(item.id)) {
            const merged = queryItems().find(
              (r) => r.product.id === product.id && r.item.location_id === loc.id,
            );
            if (merged) router.replace({ pathname: '/item/[id]', params: { id: merged.item.id } });
          }
          setMessage({ tone: 'success', text: `Moved to ${breadcrumb(loc).join(' › ')}.` });
        }}
      />

      <Sheet
        visible={panel === 'correct'}
        title={counted ? 'Correct stock' : 'Count stock'}
        onClose={() => setPanel(null)}
        testID="correct-sheet">
        <AppText tone="secondary">
          Set what is actually here now. This is saved as a correction and not counted as use.
        </AppText>
        <View style={styles.pairs}>
          <Stepper
            label="Unopened"
            value={draftUnopened}
            onChange={setDraftUnopened}
            testID="correct-unopened"
          />
          <Stepper
            label="Open pack"
            value={draftOpen}
            onChange={setDraftOpen}
            step={0.25}
            max={1}
            format={(v) => (v > 0 ? `${fractionText(v)} left` : 'None')}
            testID="correct-open"
          />
        </View>
        <Button
          label="Save count"
          icon="check"
          onPress={() => {
            correctStock(item.id, draftUnopened, draftOpen);
            setPanel(null);
            setMessage({
              tone: 'success',
              text: `Saved: ${quantityText(draftUnopened, draftOpen)}.`,
            });
          }}
          testID="correct-save"
        />
      </Sheet>

      <Sheet visible={panel === 'min'} title="Minimum stock" onClose={() => setPanel(null)}>
        <AppText tone="secondary">
          You get an alert when unopened packs drop below this. 0 means no minimum.
        </AppText>
        <Stepper
          label="Minimum unopened"
          value={draftMin}
          onChange={setDraftMin}
          testID="min-stepper"
        />
        <Button
          label="Save minimum"
          icon="check"
          onPress={() => {
            updateProduct(product.id, { min_unopened: draftMin > 0 ? draftMin : null });
            setPanel(null);
          }}
          testID="min-save"
        />
      </Sheet>

      <Sheet visible={panel === 'edit'} title="Edit details" onClose={() => setPanel(null)}>
        {fields ? (
          <ProductForm
            value={fields}
            onChange={setFields}
            nameError={fields.name.trim() ? null : 'Enter a name'}
          />
        ) : null}
        {fields ? (
          <ProductInfoForm
            value={extra}
            onChange={setExtra}
            basis={parsePackSize(fields.packSize)?.unit ?? null}
          />
        ) : null}
        <Button
          label="Save details"
          icon="check"
          disabled={!fields?.name.trim()}
          onPress={() => {
            if (!fields) return;
            updateProduct(product.id, {
              name: fields.name.trim(),
              brand: fields.brand.trim() || null,
              pack_size: fields.packSize.trim() || null,
              category: fields.category,
              barcode: fields.barcode.trim() || null,
              needs_review: false,
              ...spriteFieldsFor(fields.name, fields.brand, fields.category),
              ...productValues(
                { ...extra, source: extra.source ?? 'manual' },
                fields.packSize.trim() || null,
              ),
            });
            setPanel(null);
          }}
        />
      </Sheet>

      <Sheet visible={panel === 'use'} title="How much did you use?" onClose={() => setPanel(null)}>
        <UsePanel
          product={product}
          item={item}
          onUsed={(_result, summary) => {
            setPanel(null);
            setMessage({ tone: 'success', text: `Logged: ${summary}` });
          }}
          testID="item-use-panel"
        />
      </Sheet>

      <Sheet visible={panel === 'open'} title="Open pack" onClose={() => setPanel(null)}>
        <Stepper
          label="How much is left"
          value={draftOpen}
          onChange={setDraftOpen}
          step={0.25}
          max={1}
          format={(v) => (v > 0 ? fractionText(v) : 'Empty')}
        />
        <Button
          label="Save"
          onPress={() => {
            setOpenFraction(item.id, draftOpen);
            setPanel(null);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', gap: space.lg, alignItems: 'center' },
  flex: { flex: 1, gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  gapSm: { gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  cell: { flexGrow: 1, flexBasis: '45%' },
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  col: { flex: 1, gap: space.lg },
  pairs: { flexDirection: 'row', gap: space.md, flexWrap: 'wrap' },
});
