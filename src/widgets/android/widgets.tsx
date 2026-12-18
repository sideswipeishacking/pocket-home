'use no memo';
// react-native-android-widget turns these components into widget trees outside React's render, so
// the React Compiler's memo hooks would throw "Invalid hook call". This file opts out of it.

/**
 * Android home-screen widgets (react-native-android-widget). Read-only: tapping opens the app at
 * the right screen through a pockethome:// deep link. Rendered from the local cache.
 */
import { FlexWidget, ImageWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import type { ImageWidgetSource } from 'react-native-android-widget';

import type { WidgetSnapshot } from '../snapshot';

const C = {
  bg: '#0E1430',
  raised: '#161E42',
  border: '#26305C',
  text: '#FFF3E2',
  muted: '#A9B2D6',
  mint: '#6FE3C4',
  cyan: '#57C8F2',
  peach: '#FFB27A',
  danger: '#FF7A8A',
} as const;

const PIXEL = 'Silkscreen-Regular';

const roomImages: Record<string, ImageWidgetSource> = {
  kitchen: require('../../../assets/rooms/kitchen.png'),
  pantry: require('../../../assets/rooms/pantry.png'),
  fridge: require('../../../assets/rooms/fridge.png'),
  freezer: require('../../../assets/rooms/freezer.png'),
  bathroom: require('../../../assets/rooms/bathroom.png'),
  toilet: require('../../../assets/rooms/toilet.png'),
  utility: require('../../../assets/rooms/utility.png'),
  cleaning: require('../../../assets/rooms/cleaning.png'),
  hallway: require('../../../assets/rooms/hallway.png'),
  living: require('../../../assets/rooms/living.png'),
  bedroom: require('../../../assets/rooms/bedroom.png'),
  storage: require('../../../assets/rooms/storage.png'),
};

const levelColour = { out: C.danger, low: C.peach, forecast: C.cyan } as const;
const levelWord = { out: 'Out', low: 'Low', forecast: 'Soon' } as const;

/** Straight into the scanner, one tap from the home screen. */
function ScanPill() {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: 'pockethome://checkout' }}
      accessibilityLabel="Scan a barcode"
      style={{
        backgroundColor: C.mint,
        borderRadius: 12,
        paddingHorizontal: 10,
        paddingVertical: 4,
      }}>
      <TextWidget text="SCAN" style={{ fontFamily: PIXEL, fontSize: 11, color: C.bg }} />
    </FlexWidget>
  );
}

function Header({ title, updated, scan }: { title: string; updated: string; scan?: boolean }) {
  return (
    <FlexWidget
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        width: 'match_parent',
      }}>
      <TextWidget text={title} style={{ fontFamily: PIXEL, fontSize: 13, color: C.mint }} />
      {scan ? (
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', flexGap: 8 }}>
          <TextWidget text={updated} style={{ fontSize: 11, color: C.muted }} />
          <ScanPill />
        </FlexWidget>
      ) : (
        <TextWidget text={`Updated ${updated}`} style={{ fontSize: 11, color: C.muted }} />
      )}
    </FlexWidget>
  );
}

function Shell({
  children,
  uri,
  label,
}: {
  children: React.ReactNode;
  uri: string;
  label: string;
}) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri }}
      accessibilityLabel={label}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: C.bg,
        borderRadius: 20,
        borderWidth: 2,
        borderColor: C.border,
        padding: 12,
        flexDirection: 'column',
        flexGap: 8,
      }}>
      {children}
    </FlexWidget>
  );
}

function SignedOut({ updated }: { updated: string }) {
  return (
    <Shell uri="pockethome://today" label="Pocket Home. Open the app to sign in.">
      <Header title="Pocket Home" updated={updated} />
      <TextWidget text="Sign in to see your home." style={{ fontSize: 14, color: C.text }} />
    </Shell>
  );
}

function AlertRow({
  alert,
  compact,
}: {
  alert: WidgetSnapshot['alerts'][number];
  compact?: boolean;
}) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: `pockethome://search?product=${alert.productId}` }}
      style={{ flexDirection: 'row', alignItems: 'center', flexGap: 8, width: 'match_parent' }}>
      {alert.svg ? (
        <SvgWidget
          svg={alert.svg}
          style={{ width: compact ? 24 : 32, height: compact ? 24 : 32 }}
        />
      ) : null}
      <TextWidget
        text={`${levelWord[alert.level]}`}
        style={{
          fontSize: 11,
          color: C.bg,
          backgroundColor: levelColour[alert.level],
          paddingHorizontal: 6,
          paddingVertical: 2,
          borderRadius: 6,
        }}
      />
      <TextWidget
        text={alert.name}
        maxLines={1}
        truncate="END"
        style={{ fontSize: compact ? 13 : 14, color: C.text }}
      />
    </FlexWidget>
  );
}

export function StatusWidget({ snapshot }: { snapshot: WidgetSnapshot }) {
  if (!snapshot.signedIn) return <SignedOut updated={snapshot.updated} />;
  const { out, low } = snapshot.counts;
  return (
    <Shell
      uri="pockethome://home"
      label={`Stock: ${out} out, ${low} low. Updated ${snapshot.updated}.`}>
      <Header title="Stock" updated={snapshot.updated} />
      <FlexWidget style={{ flexDirection: 'row', flexGap: 12 }}>
        <TextWidget
          text={`${out} out`}
          style={{ fontFamily: PIXEL, fontSize: 16, color: out > 0 ? C.danger : C.muted }}
        />
        <TextWidget
          text={`${low} low`}
          style={{ fontFamily: PIXEL, fontSize: 16, color: low > 0 ? C.peach : C.muted }}
        />
      </FlexWidget>
      {snapshot.alerts.length === 0 ? (
        <TextWidget
          text="Nothing low in what you recorded."
          style={{ fontSize: 13, color: C.muted }}
        />
      ) : (
        snapshot.alerts.slice(0, 3).map((a) => <AlertRow key={a.productId} alert={a} compact />)
      )}
    </Shell>
  );
}

/** Alert rows that fit under the next task and airing line at this widget height (dp). */
function alertRowsFor(height: number): number {
  if (height >= 230) return 4;
  if (height >= 170) return 2;
  return 1;
}

function TodayBody({ snapshot, alertRows = 1 }: { snapshot: WidgetSnapshot; alertRows?: number }) {
  const shown = snapshot.alerts.slice(0, alertRows);
  const more = snapshot.alerts.length - shown.length;
  return (
    <FlexWidget style={{ flexDirection: 'column', flexGap: 6, width: 'match_parent' }}>
      {snapshot.nextTask ? (
        <FlexWidget style={{ flexDirection: 'column' }}>
          <TextWidget
            text={`Next · ${snapshot.nextTask.time}`}
            style={{ fontSize: 11, color: C.muted }}
          />
          <TextWidget
            text={snapshot.nextTask.title}
            maxLines={1}
            truncate="END"
            style={{ fontSize: 16, color: C.text, fontWeight: '600' }}
          />
        </FlexWidget>
      ) : (
        <TextWidget text="Nothing else due today." style={{ fontSize: 14, color: C.muted }} />
      )}
      {snapshot.airing ? (
        <TextWidget
          text={`Air the rooms ${snapshot.airing.time}–${snapshot.airing.until}`}
          style={{ fontSize: 13, color: C.cyan }}
        />
      ) : null}
      {shown.map((a) => (
        <AlertRow key={a.productId} alert={a} compact />
      ))}
      {more > 0 && alertRows > 1 ? (
        <TextWidget text={`+${more} more in the app`} style={{ fontSize: 11, color: C.muted }} />
      ) : null}
    </FlexWidget>
  );
}

export function TodayWidget({ snapshot, height }: { snapshot: WidgetSnapshot; height: number }) {
  if (!snapshot.signedIn) return <SignedOut updated={snapshot.updated} />;
  return (
    <Shell
      uri="pockethome://today"
      label={`Today. Next: ${snapshot.nextTask?.title ?? 'nothing'}. Updated ${snapshot.updated}.`}>
      <Header title="Today" updated={snapshot.updated} scan />
      <TodayBody snapshot={snapshot} alertRows={alertRowsFor(height)} />
    </Shell>
  );
}

type Room = WidgetSnapshot['rooms'][number];

/** "3 items", or "3 · 1 out · 1 low" when something needs buying. */
function roomLine(room: Room): string {
  const short = [
    room.out > 0 ? `${room.out} out` : null,
    room.low > 0 ? `${room.low} low` : null,
  ].filter(Boolean);
  if (short.length === 0) return `${room.items} ${room.items === 1 ? 'item' : 'items'}`;
  return [String(room.items), ...short].join(' · ');
}

function RoomGrid({ snapshot, columns }: { snapshot: WidgetSnapshot; columns: number }) {
  const rows: WidgetSnapshot['rooms'][] = [];
  const rooms = snapshot.rooms.slice(0, columns * 3);
  for (let i = 0; i < rooms.length; i += columns) rows.push(rooms.slice(i, i + columns));
  return (
    <FlexWidget style={{ flexDirection: 'column', flexGap: 6, width: 'match_parent' }}>
      {rows.map((row, r) => (
        <FlexWidget key={r} style={{ flexDirection: 'row', flexGap: 6, width: 'match_parent' }}>
          {row.map((room) => (
            <FlexWidget
              key={room.id}
              clickAction="OPEN_URI"
              clickActionData={{ uri: `pockethome://room/${room.id}` }}
              accessibilityLabel={`${room.name}: ${room.items} items, ${room.out} out, ${room.low} low`}
              style={{
                flex: 1,
                backgroundColor: C.raised,
                borderRadius: 12,
                padding: 6,
                flexDirection: 'column',
                alignItems: 'center',
              }}>
              <ImageWidget
                image={roomImages[room.kind] ?? roomImages.storage!}
                imageWidth={44}
                imageHeight={44}
              />
              <TextWidget
                text={room.name}
                maxLines={1}
                truncate="END"
                style={{ fontSize: 11, color: C.text }}
              />
              <TextWidget
                text={roomLine(room)}
                maxLines={1}
                truncate="END"
                style={{ fontSize: 10, color: room.out + room.low > 0 ? C.peach : C.muted }}
              />
            </FlexWidget>
          ))}
          {/* Empty cells keep the last row's tiles the same width as the rows above. */}
          {Array.from({ length: columns - row.length }, (_, i) => (
            <FlexWidget key={`pad-${i}`} style={{ flex: 1 }} />
          ))}
        </FlexWidget>
      ))}
    </FlexWidget>
  );
}

export function RoomsWidget({ snapshot, width }: { snapshot: WidgetSnapshot; width: number }) {
  if (!snapshot.signedIn) return <SignedOut updated={snapshot.updated} />;
  return (
    <Shell
      uri="pockethome://home"
      label={`Rooms. ${snapshot.rooms.length} rooms. Updated ${snapshot.updated}.`}>
      <Header title="Rooms" updated={snapshot.updated} />
      <RoomGrid snapshot={snapshot} columns={width >= 360 ? 4 : 3} />
    </Shell>
  );
}

export function WideWidget({ snapshot, width }: { snapshot: WidgetSnapshot; width: number }) {
  if (!snapshot.signedIn) return <SignedOut updated={snapshot.updated} />;
  return (
    <Shell uri="pockethome://today" label={`Pocket Home overview. Updated ${snapshot.updated}.`}>
      <Header title="Pocket Home" updated={snapshot.updated} />
      <FlexWidget style={{ flexDirection: 'row', flexGap: 12, width: 'match_parent' }}>
        <FlexWidget style={{ flex: 2, flexDirection: 'column', flexGap: 6 }}>
          <TodayBody snapshot={snapshot} />
          {snapshot.alerts.slice(1, 4).map((a) => (
            <AlertRow key={a.productId} alert={a} compact />
          ))}
        </FlexWidget>
        <FlexWidget style={{ flex: 3 }}>
          <RoomGrid snapshot={snapshot} columns={width >= 600 ? 4 : 3} />
        </FlexWidget>
      </FlexWidget>
    </Shell>
  );
}

export const ANDROID_WIDGETS = [
  'PocketStatus',
  'PocketToday',
  'PocketRooms',
  'PocketWide',
] as const;
export type AndroidWidgetName = (typeof ANDROID_WIDGETS)[number];

export function renderAndroidWidget(
  name: string,
  snapshot: WidgetSnapshot,
  width: number,
  height: number,
) {
  switch (name) {
    case 'PocketToday':
      return <TodayWidget snapshot={snapshot} height={height} />;
    case 'PocketRooms':
      return <RoomsWidget snapshot={snapshot} width={width} />;
    case 'PocketWide':
      return <WideWidget snapshot={snapshot} width={width} />;
    default:
      return <StatusWidget snapshot={snapshot} />;
  }
}
