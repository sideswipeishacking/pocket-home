/** iOS "Rooms" widget: room tiles with item counts and low stock. See PocketToday for the rules. */
import { HStack, Image, Link, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { IosWidgetProps } from './types';

const PocketRooms = (props: IosWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const bg = '#0E1430';
  const text = '#FFF3E2';
  const muted = '#A9B2D6';
  const mint = '#6FE3C4';
  const peach = '#FFB27A';
  const family = env.widgetFamily ?? 'systemMedium';
  const columns = family === 'systemExtraLarge' ? 6 : 4;
  const count = family === 'systemMedium' ? 4 : family === 'systemLarge' ? 8 : 12;
  const rooms = props.rooms.slice(0, count);
  const rows: (typeof rooms)[] = [];
  for (let i = 0; i < rooms.length; i += columns) rows.push(rooms.slice(i, i + columns));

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
      spacing={8}
      modifiers={[containerBackground(bg, 'widget'), widgetURL('pockethome://home')]}>
      <HStack>
        <Text modifiers={[font({ family: 'Silkscreen-Regular', size: 13 }), foregroundStyle(mint)]}>
          Rooms
        </Text>
        <Spacer />
        <Text
          modifiers={[
            font({ size: 11 }),
            foregroundStyle(muted),
          ]}>{`Updated ${props.updated}`}</Text>
      </HStack>
      {rows.map((row, r) => (
        <HStack key={String(r)} spacing={8}>
          {row.map((room) => (
            <Link key={room.id} destination={`pockethome://room/${room.id}`}>
              <VStack spacing={2}>
                {room.image ? (
                  <Image uiImage={room.image} modifiers={[frame({ width: 40, height: 40 })]} />
                ) : null}
                <Text modifiers={[font({ size: 11 }), foregroundStyle(text), lineLimit(1)]}>
                  {room.name}
                </Text>
                <Text
                  modifiers={[
                    font({ size: 10 }),
                    foregroundStyle(room.out + room.low > 0 ? peach : muted),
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
        </HStack>
      ))}
      <Spacer />
    </VStack>
  );
};

export default createWidget<IosWidgetProps>('PocketRooms', PocketRooms);
