/**
 * Receipt review: the photo (kept for reference), the lines (typed, pasted or parsed), each
 * matched to one of your products with a confidence, deposit and discount kept apart, and one
 * confirm that adds the purchases to stock exactly once.
 */
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  InlineMessage,
  ListRow,
  PixelIcon,
  SectionHeader,
  Sheet,
  Stepper,
  Tag,
  TextField,
} from '@/components';
import type { ReceiptLine } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { categories, type CategoryKey } from '@/features/inventory/categories';
import { breadcrumb, createItem, queryLocations, queryProducts } from '@/features/inventory/repo';
import { LocationPicker } from '@/features/inventory/ui/LocationPicker';
import { receiptImageUri, saveReceiptPhoto } from '@/features/receipts/images';
import {
  isTextReaderAvailable,
  readText as readPhotoText,
  receiptTextFromOcr,
} from '@/features/recognition';
import { normalise, SUGGEST } from '@/features/receipts/match';
import {
  addManualLine,
  applyReceiptText,
  confirmReceipt,
  deleteLine,
  deleteReceipt,
  isAdjustment,
  queryLines,
  queryReceipt,
  updateLine,
  updateReceipt,
} from '@/features/receipts/repo';
import { RETAILERS } from '@/features/shopping/repo';
import { confirmAction } from '@/lib/confirm';
import { formatCents, parseMoney } from '@/lib/money';
import { useLayout } from '@/lib/useLayout';
import { SpriteView } from '@/sprites';
import { colors, radius, space } from '@/theme';

type Props = { receiptId: string };

/** "[Deposit] Pfand" -> "Pfand": the marker is how the line is stored, not what it says. */
const adjustmentName = (line: ReceiptLine) =>
  line.raw_text.replace(/^\[(Deposit|Discount)\]\s*/, '');

export function ReceiptReview({ receiptId }: Props) {
  const { isTabletLayout } = useLayout();
  const data = useDbQuery(
    () => {
      const receipt = queryReceipt(receiptId);
      return receipt
        ? {
            receipt,
            lines: queryLines(receiptId),
            products: queryProducts(),
            locations: queryLocations(),
          }
        : null;
    },
    ['receipts', 'receipt_lines', 'products', 'locations'],
    [receiptId],
  );
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  const [result, setResult] = useState<{
    tone: 'success' | 'info' | 'warning';
    text: string;
  } | null>(null);
  const [editing, setEditing] = useState<ReceiptLine | null>(null);
  const [search, setSearch] = useState('');
  const [qty, setQty] = useState(1);
  const [lineTotal, setLineTotal] = useState('');
  const [picking, setPicking] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<CategoryKey>('food');
  const [manualName, setManualName] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [totalText, setTotalText] = useState('');

  const imagePath = data?.receipt.image_path ?? null;
  useEffect(() => {
    let live = true;
    void receiptImageUri(receiptId, imagePath).then((uri) => {
      if (live) setImageUri(uri);
    });
    return () => {
      live = false;
    };
  }, [receiptId, imagePath]);

  if (!data) {
    return (
      <EmptyState
        illustration="no-results"
        title="Receipt not found"
        body="It may have been removed on another device."
      />
    );
  }
  const { receipt, lines, products, locations } = data;
  const confirmed = receipt.parse_state === 'confirmed';
  const items = lines.filter((l) => !isAdjustment(l));
  const adjustments = lines.filter(isAdjustment);
  const deposits = adjustments.filter((a) => a.raw_text.startsWith('[Deposit]'));
  const discounts = adjustments.filter((a) => a.raw_text.startsWith('[Discount]'));
  const matched = items.filter((l) => l.product_id && !l.needs_review);
  const itemsTotal = items.reduce((s, l) => s + (l.line_total_cents ?? 0), 0);
  const byId = new Map(products.map((p) => [p.id, p]));

  const photo = async (camera: boolean) => {
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 };
    const picked = await (
      camera ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options)
    ).catch(() => null);
    if (!picked || picked.canceled || !picked.assets[0]) return;
    const uri = picked.assets[0].uri;
    setImageUri(saveReceiptPhoto(receiptId, uri));
    if (!isTextReaderAvailable()) return;
    // Read on the phone (Apple Vision / ML Kit); nothing is uploaded for reading.
    setReading(true);
    try {
      const read = receiptTextFromOcr(await readPhotoText(uri));
      if (read.trim()) {
        setText(read);
        applyText(read);
      } else {
        setResult({
          tone: 'warning',
          text: 'No text found on the photo. Retake it flat and in good light, or type the lines.',
        });
      }
    } catch {
      setResult({ tone: 'warning', text: "The photo couldn't be read. Type or paste the lines." });
    } finally {
      setReading(false);
    }
  };

  const applyText = (source: string) => {
    const r = applyReceiptText(receiptId, source);
    const notes = [
      r.skipped.length ? `Ignored ${r.skipped.length} (headers, card info).` : '',
      r.flagged ? `${r.flagged} unclear, marked “Check”.` : 'Check the ones marked “Check”.',
      r.balanced === false ? 'The lines don’t add up to the printed total yet: compare them.' : '',
      r.balanced === true ? 'The lines add up to the printed total.' : '',
    ];
    setResult({
      tone: r.lines > 0 ? (r.balanced === false ? 'warning' : 'success') : 'warning',
      text:
        r.lines > 0
          ? `Read ${r.lines} lines. ${notes.filter(Boolean).join(' ')}`
          : 'No priced lines found. Each line needs a name and a price, like “Milch 1,29”.',
    });
  };

  const readText = () => {
    if (text.trim()) applyText(text);
  };

  const openLine = (line: ReceiptLine) => {
    setEditing(line);
    setSearch('');
    setQty(line.quantity ?? 1);
    setLineTotal(
      line.line_total_cents !== null
        ? (line.line_total_cents / 100).toFixed(2).replace('.', ',')
        : '',
    );
    setNewName(line.raw_text);
  };

  const confirm = async () => {
    const unresolved = items.length - matched.length;
    const ok = await confirmAction({
      title: 'Confirm purchase?',
      message: `${matched.length} ${matched.length === 1 ? 'line is' : 'lines are'} added to stock once.${unresolved ? ` ${unresolved} unresolved ${unresolved === 1 ? 'line is' : 'lines are'} kept on the receipt but don't change stock.` : ''}`,
      confirmLabel: 'Confirm',
    });
    if (!ok) return;
    const r = confirmReceipt(receiptId);
    setResult(
      r === 'already'
        ? { tone: 'info', text: 'This receipt was already confirmed. Stock was not changed again.' }
        : {
            tone: 'success',
            text: `Added ${r.added} ${r.added === 1 ? 'purchase' : 'purchases'} to stock.${r.unresolved ? ` ${r.unresolved} unresolved.` : ''}`,
          },
    );
  };

  const statusOf = (l: ReceiptLine) =>
    !l.product_id
      ? { label: 'No match', tone: 'danger' as const }
      : l.needs_review
        ? { label: 'Check', tone: 'warning' as const }
        : { label: 'Matched', tone: 'success' as const };

  const head = (
    <Card>
      <View style={styles.row}>
        <View style={styles.flex}>
          <AppText variant="heading">{receipt.retailer ?? 'Receipt'}</AppText>
          <AppText tone="secondary">
            {new Date(receipt.purchased_at ?? receipt.created_at).toLocaleDateString()}
          </AppText>
        </View>
        {confirmed ? (
          <Tag label="Confirmed" tone="success" />
        ) : (
          <Tag
            label={`${matched.length} of ${items.length} matched`}
            tone={matched.length === items.length && items.length > 0 ? 'success' : 'warning'}
          />
        )}
      </View>
      {!confirmed ? (
        <View style={styles.chips}>
          {[null, ...RETAILERS].map((r) => (
            <Pressable
              key={r ?? 'none'}
              onPress={() => updateReceipt(receiptId, { retailer: r })}
              accessibilityRole="radio"
              accessibilityState={{ checked: receipt.retailer === r }}
              style={[styles.chip, receipt.retailer === r ? styles.chipOn : null]}>
              <AppText variant="caption" tone={receipt.retailer === r ? 'onAccent' : 'primary'}>
                {r ?? 'No shop'}
              </AppText>
            </Pressable>
          ))}
        </View>
      ) : null}
      {imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={[styles.photo, isTabletLayout ? styles.photoTall : null]}
          contentFit="contain"
          accessibilityLabel="Receipt photo"
        />
      ) : (
        <AppText tone="secondary">No photo yet.</AppText>
      )}
      {!confirmed ? (
        <View style={styles.pair}>
          <View style={styles.flex}>
            <Button
              label={imageUri ? 'Retake photo' : 'Take photo'}
              icon="camera"
              variant="secondary"
              onPress={() => void photo(true)}
              testID="receipt-photo"
            />
          </View>
          <View style={styles.flex}>
            <Button label="From photos" variant="secondary" onPress={() => void photo(false)} />
          </View>
        </View>
      ) : null}
    </Card>
  );

  const entry = !confirmed ? (
    <Card>
      <SectionHeader title="Receipt lines" icon="edit" iconColour={colors.accent.cyan} />
      {reading ? (
        <AppText tone="info">Reading the receipt on this phone…</AppText>
      ) : (
        <AppText variant="caption" tone="secondary">
          {isTextReaderAvailable()
            ? 'Take a photo and the lines are read on this phone. You can also paste or type them, one per line with the price, e.g. “Milch 1L 1,29”.'
            : 'Paste the lines (your phone can usually copy text from a photo) or type them, one per line with the price, e.g. “Milch 1L 1,29”. Reading photos comes with the next app version.'}
        </AppText>
      )}
      <TextField
        label="Paste or type lines"
        value={text}
        onChangeText={setText}
        multiline
        numberOfLines={5}
        textAlignVertical="top"
        placeholder={'Item name   0,00\nItem name   0,00\nSUMME       0,00'}
        testID="receipt-text"
      />
      <Button
        label="Read lines"
        icon="list"
        onPress={readText}
        disabled={!text.trim()}
        testID="receipt-read"
      />
      <View style={styles.pair}>
        <View style={styles.flex}>
          <TextField
            label="Or add one line"
            value={manualName}
            onChangeText={setManualName}
            placeholder="Bananen"
            testID="receipt-manual-name"
          />
        </View>
        <View style={styles.price}>
          <TextField
            label="Price"
            value={manualPrice}
            onChangeText={setManualPrice}
            keyboardType="decimal-pad"
            placeholder="0,00"
            testID="receipt-manual-price"
          />
        </View>
      </View>
      <Button
        label="Add line"
        variant="secondary"
        icon="plus"
        disabled={!manualName.trim() || parseMoney(manualPrice) === null}
        onPress={() => {
          addManualLine(receiptId, manualName, 1, parseMoney(manualPrice) ?? 0);
          setManualName('');
          setManualPrice('');
        }}
        testID="receipt-manual-add"
      />
    </Card>
  ) : null;

  const lineList = (
    <Card testID="receipt-lines">
      {items.length === 0 ? (
        <AppText tone="secondary">No lines yet.</AppText>
      ) : (
        items.map((l) => {
          const product = l.product_id ? byId.get(l.product_id) : undefined;
          const s = statusOf(l);
          const where = l.location_id
            ? (locations.find((x) => x.id === l.location_id) ?? null)
            : null;
          return (
            <ListRow
              key={l.id}
              title={product ? product.name : l.raw_text}
              subtitle={[
                product ? `Receipt: ${l.raw_text}` : 'Not matched to a product',
                l.quantity && l.quantity !== 1 ? `× ${l.quantity}` : null,
                l.confidence !== null && product
                  ? `${Math.round(l.confidence * 100)}% match`
                  : null,
                where ? breadcrumb(where).join(' › ') : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              leading={
                product ? (
                  <SpriteView product={product} size={36} />
                ) : (
                  <PixelIcon name="warning" size={24} color={colors.accent.peach} />
                )
              }
              trailing={
                <>
                  <AppText variant="bodyStrong">
                    {l.line_total_cents !== null ? formatCents(l.line_total_cents) : '—'}
                  </AppText>
                  <Tag label={s.label} tone={s.tone} />
                </>
              }
              onPress={confirmed ? undefined : () => openLine(l)}
              accessibilityLabel={`${product ? product.name : l.raw_text}, ${l.line_total_cents !== null ? formatCents(l.line_total_cents) : 'no price'}, ${s.label}`}
              testID={`receipt-line-${l.raw_text}`}
            />
          );
        })
      )}
    </Card>
  );

  const totals = (
    <Card>
      <View style={styles.row}>
        <AppText style={styles.flex}>Items</AppText>
        <AppText variant="numeric">{formatCents(itemsTotal)}</AppText>
      </View>
      {/* Deposit and discount stay apart from the items; each lists the receipt lines behind it. */}
      <View>
        <View style={styles.row}>
          <AppText tone="secondary" style={styles.flex}>
            Deposit (Pfand)
          </AppText>
          <AppText variant="numeric">{formatCents(receipt.deposit_cents ?? 0)}</AppText>
        </View>
        {deposits.length > 0 ? (
          <AppText variant="caption" tone="secondary">
            {deposits.map(adjustmentName).join(', ')}
          </AppText>
        ) : null}
      </View>
      <View>
        <View style={styles.row}>
          <AppText tone="secondary" style={styles.flex}>
            Discount
          </AppText>
          <AppText variant="numeric" tone="success">
            {formatCents(-(receipt.discount_cents ?? 0))}
          </AppText>
        </View>
        {discounts.length > 0 ? (
          <AppText variant="caption" tone="secondary">
            {discounts.map(adjustmentName).join(', ')}
          </AppText>
        ) : null}
      </View>
      <View style={styles.row}>
        <AppText variant="bodyStrong" style={styles.flex}>
          Total paid
        </AppText>
        <AppText variant="heading">
          {receipt.total_cents !== null ? formatCents(receipt.total_cents) : '—'}
        </AppText>
      </View>
      {!confirmed ? (
        <View style={styles.pair}>
          <View style={styles.flex}>
            <TextField
              label="Correct total"
              optional
              value={totalText}
              onChangeText={setTotalText}
              keyboardType="decimal-pad"
              placeholder={receipt.total_cents !== null ? formatCents(receipt.total_cents) : '0,00'}
            />
          </View>
          <View style={styles.setButton}>
            <Button
              label="Set"
              variant="secondary"
              fullWidth={false}
              disabled={parseMoney(totalText) === null}
              onPress={() => {
                updateReceipt(receiptId, { total_cents: parseMoney(totalText) });
                setTotalText('');
              }}
            />
          </View>
        </View>
      ) : null}
    </Card>
  );

  const actions = (
    <View style={styles.gap}>
      {result ? <InlineMessage tone={result.tone} message={result.text} assertive /> : null}
      {confirmed ? (
        <InlineMessage
          tone="success"
          title="Confirmed"
          message={`Stock was updated on ${new Date(receipt.confirmed_at ?? receipt.created_at).toLocaleString()}.`}
        />
      ) : (
        <Button
          label="Confirm purchase"
          icon="check"
          onPress={() => void confirm()}
          disabled={items.length === 0 || receipt.total_cents === null}
          testID="receipt-confirm"
        />
      )}
      {receipt.total_cents === null && !confirmed ? (
        <AppText variant="caption" tone="secondary">
          Add the lines or the total before confirming.
        </AppText>
      ) : null}
      {!confirmed ? (
        <Button
          label="Delete receipt"
          variant="ghost"
          icon="trash"
          onPress={async () => {
            const ok = await confirmAction({
              title: 'Delete this receipt?',
              message: 'Its lines and photo reference are removed. Stock is not changed.',
              confirmLabel: 'Delete',
              destructive: true,
            });
            if (ok) {
              deleteReceipt(receiptId);
              router.back();
            }
          }}
        />
      ) : null}
    </View>
  );

  const q = normalise(search);
  const choices = (
    q ? products.filter((p) => normalise(`${p.name} ${p.brand ?? ''}`).includes(q)) : products
  ).slice(0, 8);

  return (
    <View style={styles.gap} testID="receipt-review">
      {isTabletLayout ? (
        <View style={styles.columns}>
          <View style={styles.col}>
            {head}
            {entry}
          </View>
          <View style={styles.col}>
            {lineList}
            {totals}
            {actions}
          </View>
        </View>
      ) : (
        <>
          {head}
          {entry}
          {lineList}
          {totals}
          {actions}
        </>
      )}

      <Sheet
        visible={!!editing}
        title="Receipt line"
        onClose={() => setEditing(null)}
        testID="line-sheet">
        {editing ? (
          <>
            <AppText tone="secondary">{`On the receipt: “${editing.raw_text}”`}</AppText>
            <TextField
              label="Find your product"
              value={search}
              onChangeText={setSearch}
              placeholder="Type to search"
              testID="line-search"
            />
            {choices.map((p) => (
              <ListRow
                key={p.id}
                title={p.name}
                subtitle={p.brand}
                leading={<SpriteView product={p} size={32} />}
                trailing={
                  editing.product_id === p.id ? <AppText tone="success">Chosen</AppText> : null
                }
                onPress={() => {
                  updateLine(editing.id, {
                    product_id: p.id,
                    needs_review: false,
                    confidence: Math.max(editing.confidence ?? 0, SUGGEST),
                  });
                  setEditing({ ...editing, product_id: p.id, needs_review: false });
                }}
                chevron={false}
                testID={`line-choose-${p.name}`}
              />
            ))}
            {editing.product_id && editing.needs_review ? (
              <Button
                label="The suggested match is right"
                variant="secondary"
                icon="check"
                onPress={() => {
                  updateLine(editing.id, { needs_review: false });
                  setEditing(null);
                }}
                testID="line-accept"
              />
            ) : null}
            <View style={styles.newProduct}>
              <AppText variant="bodyStrong">Not in your products?</AppText>
              <TextField label="New product name" value={newName} onChangeText={setNewName} />
              <View style={styles.chips}>
                {categories.map((c) => (
                  <Pressable
                    key={c.key}
                    onPress={() => setNewCategory(c.key)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: newCategory === c.key }}
                    style={[styles.chip, newCategory === c.key ? styles.chipOn : null]}>
                    <AppText
                      variant="caption"
                      tone={newCategory === c.key ? 'onAccent' : 'primary'}>
                      {c.label}
                    </AppText>
                  </Pressable>
                ))}
              </View>
              <Button
                label="Create and use"
                variant="secondary"
                icon="plus"
                disabled={!newName.trim()}
                onPress={() => {
                  const { productId } = createItem({
                    name: newName,
                    brand: null,
                    category: newCategory,
                    packSize: null,
                    barcode: null,
                    locationId: editing.location_id,
                    unopened: null,
                    openFraction: 0,
                    min: null,
                    important: false,
                    needsReview: false,
                  });
                  updateLine(editing.id, {
                    product_id: productId,
                    needs_review: false,
                    confidence: 1,
                  });
                  setEditing(null);
                }}
              />
            </View>
            <Stepper label="Quantity" value={qty} min={1} onChange={setQty} />
            <TextField
              label="Line total"
              value={lineTotal}
              onChangeText={setLineTotal}
              keyboardType="decimal-pad"
              error={lineTotal && parseMoney(lineTotal) === null ? 'Use a price like 1,99' : null}
            />
            <ListRow
              title="Put away in"
              subtitle={
                editing.location_id
                  ? breadcrumb(locations.find((l) => l.id === editing.location_id) ?? null).join(
                      ' › ',
                    )
                  : 'Where it is already kept'
              }
              onPress={() => setPicking(true)}
            />
            <Button
              label="Save line"
              icon="check"
              onPress={() => {
                const cents = parseMoney(lineTotal);
                updateLine(editing.id, {
                  quantity: qty,
                  line_total_cents: cents,
                  unit_price_cents: cents !== null ? Math.round(cents / qty) : null,
                });
                setEditing(null);
              }}
              testID="line-save"
            />
            <Button
              label="Not a product (ignore line)"
              variant="ghost"
              icon="trash"
              onPress={() => {
                deleteLine(editing.id);
                setEditing(null);
              }}
            />
          </>
        ) : null}
      </Sheet>
      <LocationPicker
        visible={picking}
        title="Put away in…"
        selectedId={editing?.location_id ?? null}
        onClose={() => setPicking(false)}
        onSelect={(l) => {
          if (editing) {
            updateLine(editing.id, { location_id: l.id });
            setEditing({ ...editing, location_id: l.id });
          }
          setPicking(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.lg },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pair: { flexDirection: 'row', gap: space.md, alignItems: 'flex-end' },
  price: { width: 110 },
  setButton: { paddingBottom: 2 },
  photo: {
    width: '100%',
    height: 220,
    borderRadius: radius.chip,
    backgroundColor: colors.bg.sunken,
  },
  photoTall: { height: 420 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: {
    minHeight: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.border.control,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.accent.cyan, borderColor: colors.accent.cyan },
  newProduct: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  columns: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  col: { flex: 1, gap: space.lg },
});
