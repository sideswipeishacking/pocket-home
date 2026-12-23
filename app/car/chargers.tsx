/** Find charging stations near a place, from the official Austrian register (E-Control). */
import { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  InlineMessage,
  ListRow,
  Screen,
  SectionHeader,
  Tag,
  TextField,
  ToggleRow,
} from '@/components';
import { readMeta, writeMeta } from '@/db/sync';
import {
  ATTRIBUTION,
  ChargerError,
  findChargers,
  inAustria,
  parsePlace,
  readAccess,
  REGISTER_URL,
  saveAccess,
  type ChargerAccess,
  type Place,
  type Station,
} from '@/features/car/chargers';
import { ChoiceChips } from '@/features/chores/ui/ChoiceChips';
import { space } from '@/theme';

const POWER = [
  { value: '0', label: 'Any' },
  { value: '11', label: '11 kW+' },
  { value: '50', label: '50 kW+' },
  { value: '150', label: '150 kW+' },
];

const LAST_PLACE = 'chargers_last_place';

function openInMaps(s: Station) {
  if (s.lat == null || s.lon == null) return;
  const label = encodeURIComponent(s.name);
  const url =
    Platform.OS === 'ios'
      ? `maps:?q=${label}&ll=${s.lat},${s.lon}`
      : `geo:${s.lat},${s.lon}?q=${s.lat},${s.lon}(${label})`;
  void Linking.openURL(url).catch(() =>
    Linking.openURL(
      `https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lon}#map=17/${s.lat}/${s.lon}`,
    ),
  );
}

export default function Chargers() {
  const [access, setAccess] = useState<ChargerAccess | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [placeText, setPlaceText] = useState(() => readMeta(LAST_PLACE) ?? '');
  const [minKw, setMinKw] = useState('0');
  const [freeOnly, setFreeOnly] = useState(false);
  const [stations, setStations] = useState<Station[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void readAccess().then(setAccess);
  }, []);

  const place: Place | null = parsePlace(placeText);
  const search = async () => {
    if (!place || !access) return;
    setBusy(true);
    setError(null);
    writeMeta(LAST_PLACE, placeText.trim());
    try {
      setStations(await findChargers(place, access));
    } catch (e) {
      setError(e instanceof ChargerError ? e.message : 'The search failed. Try again.');
      if (e instanceof ChargerError && (e.kind === 'key' || e.kind === 'domain')) setEditing(true);
    } finally {
      setBusy(false);
    }
  };

  const shown = (stations ?? [])
    .filter((s) => (s.maxKw ?? 0) >= Number(minKw))
    .filter((s) => !freeOnly || s.free > 0)
    .slice(0, 30);

  if (access === undefined) return <Screen>{null}</Screen>;

  return (
    <Screen edges={['left', 'right', 'bottom']} testID="chargers-screen">
      {!access || editing ? (
        <AccessCard
          current={access}
          onSaved={(a) => {
            setAccess(a);
            setEditing(false);
          }}
        />
      ) : (
        <>
          <Card>
            <TextField
              label="Where"
              value={placeText}
              onChangeText={setPlaceText}
              placeholder="48.2082, 16.3738 or a maps link"
              hint="Paste coordinates or a link from your maps app (share a place, copy the link)."
              error={placeText.trim() && !place ? 'No coordinates found in this.' : null}
              autoCapitalize="none"
              testID="chargers-place"
            />
            {place && !inAustria(place) ? (
              <InlineMessage
                tone="warning"
                message="This is outside Austria: the register only lists Austrian chargers."
              />
            ) : null}
            <ChoiceChips
              showLabel
              label="Power"
              choices={POWER}
              selected={[minKw]}
              single
              onToggle={setMinKw}
            />
            <ToggleRow
              label="Only with a free charge point now"
              value={freeOnly}
              onChange={setFreeOnly}
            />
            <Button
              label="Find chargers"
              icon="search"
              loading={busy}
              disabled={!place}
              onPress={() => void search()}
              testID="chargers-search"
            />
          </Card>
          {error ? <InlineMessage tone="warning" message={error} /> : null}
          {stations ? (
            <View style={styles.section}>
              <SectionHeader
                title="Nearest"
                icon="map"
                detail={`${shown.length} of ${stations.length}`}
              />
              {shown.length === 0 ? (
                <AppText tone="secondary">
                  None match. Try a lower power or show busy ones too.
                </AppText>
              ) : (
                shown.map((s) => (
                  <ListRow
                    key={s.id}
                    title={s.name}
                    subtitle={[
                      [
                        s.distanceKm != null
                          ? `${s.distanceKm.toFixed(1).replace('.', ',')} km`
                          : null,
                        s.operator,
                      ]
                        .filter(Boolean)
                        .join(' · '),
                      s.address,
                      [
                        s.maxKw != null ? `up to ${Math.round(s.maxKw)} kW` : null,
                        [...new Set(s.points.flatMap((p) => p.plugs))].join(', ') || null,
                        s.points.find((p) => p.price)?.price ?? null,
                        s.open247 ? 'open 24/7' : null,
                      ]
                        .filter(Boolean)
                        .join(' · '),
                    ]
                      .filter(Boolean)
                      .join('\n')}
                    trailing={
                      <Tag
                        label={
                          s.free > 0
                            ? `${s.free} free`
                            : s.points.some((p) => p.status === 'busy')
                              ? 'Busy'
                              : 'No live status'
                        }
                        tone={s.free > 0 ? 'success' : 'info'}
                      />
                    }
                    onPress={() => openInMaps(s)}
                    accessibilityHint="Opens the place in your maps app"
                  />
                ))
              )}
            </View>
          ) : null}
          <Button label="Change the key" variant="ghost" onPress={() => setEditing(true)} />
        </>
      )}
      <View style={styles.attribution}>
        <AppText variant="caption" tone="secondary">
          {ATTRIBUTION}. Live status and prices come from the operators through the register and can
          be out of date or wrong; check at the charger.
        </AppText>
        <Button
          label="E-Control"
          variant="ghost"
          onPress={() => void Linking.openURL('https://www.e-control.at/')}
        />
      </View>
    </Screen>
  );
}

function AccessCard({
  current,
  onSaved,
}: {
  current: ChargerAccess | null;
  onSaved: (a: ChargerAccess | null) => void;
}) {
  const [key, setKey] = useState(current?.key ?? '');
  const [domain, setDomain] = useState(current?.domain ?? '');
  return (
    <Card>
      <SectionHeader title="Your key for the register" icon="lock" />
      <AppText tone="secondary">
        The official charging register is free, but each user needs their own key. Register at
        ladestellen.at with a domain name of your choice (for example pockethome.local); the key
        comes by email. It stays on this phone and is not shared with the household.
      </AppText>
      <Button
        label="Register for a key"
        variant="secondary"
        onPress={() => void Linking.openURL(REGISTER_URL)}
        accessibilityHint="Opens ladestellen.at in your browser"
      />
      <TextField
        label="Key"
        value={key}
        onChangeText={setKey}
        secret
        autoCapitalize="none"
        testID="chargers-key"
      />
      <TextField
        label="Domain you registered"
        value={domain}
        onChangeText={setDomain}
        placeholder="pockethome.local"
        autoCapitalize="none"
        testID="chargers-domain"
      />
      <Button
        label="Save"
        icon="check"
        disabled={!key.trim() || !domain.trim()}
        onPress={async () => {
          const a = { key: key.trim(), domain: domain.trim() };
          await saveAccess(a);
          onSaved(await readAccess());
        }}
        testID="chargers-save-key"
      />
      {current ? (
        <Button
          label="Remove the key"
          variant="danger"
          onPress={async () => {
            await saveAccess(null);
            onSaved(null);
          }}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.xs },
  attribution: { gap: space.xs, paddingTop: space.md },
});
