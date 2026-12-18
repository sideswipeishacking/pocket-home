/**
 * iOS "Rooms" widget: room tiles with item counts and low stock. See PocketToday for the rules.
 * Room pictures are 256 px files: each is made resizable and framed into its tile.
 */
import { HStack, Image, Link, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  aspectRatio,
  background,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  minimumScaleFactor,
  padding,
  resizable,
  shapes,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { IosWidgetProps } from './types';

const PocketRooms = (props: IosWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const bg = '#0E1430';
  const card = '#1A2352';
  const text = '#FFF3E2';
  const muted = '#A9B2D6';
  const mint = '#6FE3C4';
  const peach = '#FFB27A';
  const danger = '#FF7A8A';
  const family = env.widgetFamily ?? 'systemMedium';
  const columns = family === 'systemExtraLarge' ? 6 : 4;
  const count = family === 'systemMedium' ? 4 : family === 'systemLarge' ? 8 : 12;
  const tile = family === 'systemMedium' ? 58 : family === 'systemLarge' ? 66 : 84;
  const rooms = props.rooms.slice(0, count);
  const rows: (typeof rooms)[] = [];
  for (let i = 0; i < rooms.length; i += columns) rows.push(rooms.slice(i, i + columns));
  const low = props.rooms.reduce((n, r) => n + r.low + r.out, 0);

  if (!props.signedIn) {
    return (
      <VStack modifiers={[containerBackground(bg, 'widget'), widgetURL('pockethome://home')]}>
        <Text modifiers={[font({ size: 13 }), foregroundStyle(text)]}>
          Sign in to see your rooms.
        </Text>
      </VStack>
    );
  }
  return (
    <VStack
      alignment="leading"
      spacing={family === 'systemMedium' ? 6 : 10}
      modifiers={[containerBackground(bg, 'widget'), widgetURL('pockethome://home')]}>
      <HStack spacing={6}>
        <Text modifiers={[font({ size: 12, weight: 'heavy' }), foregroundStyle(mint)]}>ROOMS</Text>
        <Spacer />
        <Text
          modifiers={[
            font({ size: 10, weight: 'semibold' }),
            foregroundStyle(low > 0 ? peach : muted),
          ]}>
          {low > 0 ? `${low} low or out` : `Updated ${props.updated}`}
        </Text>
      </HStack>
      {rows.map((row, r) => (
        <HStack key={String(r)} spacing={8} alignment="top">
          {row.map((room) => (
            <Link key={room.id} destination={`pockethome://room/${room.id}`}>
              <VStack spacing={3} modifiers={[frame({ width: tile })]}>
                <VStack
                  modifiers={[
                    frame({ width: tile, height: tile }),
                    background(card, shapes.roundedRectangle({ cornerRadius: 12 })),
                  ]}>
                  {room.image ? (
                    <Image
                      uiImage={room.image}
                      modifiers={[
                        resizable(),
                        aspectRatio({ contentMode: 'fit' }),
                        padding({ all: 3 }),
                        frame({ width: tile, height: tile }),
                      ]}
                    />
                  ) : null}
                </VStack>
                <Text
                  modifiers={[
                    font({ size: 11, weight: 'semibold' }),
                    foregroundStyle(text),
                    lineLimit(1),
                    minimumScaleFactor(0.75),
                  ]}>
                  {room.name}
                </Text>
                <Text
                  modifiers={[
                    font({ size: 10, weight: 'bold' }),
                    foregroundStyle(room.out > 0 ? danger : room.low > 0 ? peach : muted),
                    lineLimit(1),
                  ]}>
                  {room.out > 0
                    ? `${room.out} out`
                    : room.low > 0
                      ? `${room.low} low`
                      : `${room.items} ${room.items === 1 ? 'item' : 'items'}`}
                </Text>
              </VStack>
            </Link>
          ))}
          <Spacer />
        </HStack>
      ))}
      <Spacer />
    </VStack>
  );
};

export default createWidget<IosWidgetProps>('PocketRooms', PocketRooms);
