/**
 * iOS "Today" widget (WidgetKit via expo-widgets). A 'widget' function is serialised into the
 * widget extension, so it may only use its props, the environment and @expo/ui: no helpers or
 * constants from this file. Read-only; taps open pockethome://today.
 */
import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  padding,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { IosWidgetProps } from './types';

const PocketToday = (props: IosWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const bg = '#0E1430';
  const text = '#FFF3E2';
  const muted = '#A9B2D6';
  const mint = '#6FE3C4';
  const cyan = '#57C8F2';
  const peach = '#FFB27A';
  const danger = '#FF7A8A';
  const family = env.widgetFamily ?? 'systemSmall';
  const short = props.low + props.out;

  if (family === 'accessoryInline') {
    return (
      <Text modifiers={[widgetURL('pockethome://today')]}>
        {props.next
          ? `${props.next.time} ${props.next.title}`
          : short > 0
            ? `${short} items low`
            : 'Pocket Home'}
      </Text>
    );
  }
  if (family === 'accessoryCircular') {
    return (
      <VStack modifiers={[widgetURL('pockethome://home')]}>
        <Text modifiers={[font({ size: 22, weight: 'bold' })]}>{String(short)}</Text>
        <Text modifiers={[font({ size: 10 })]}>low</Text>
      </VStack>
    );
  }
  if (family === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" modifiers={[widgetURL('pockethome://today')]}>
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), lineLimit(1)]}>
          {props.next ? props.next.title : 'Nothing else today'}
        </Text>
        <Text modifiers={[font({ size: 12 })]}>{props.next ? props.next.time : ''}</Text>
        <Text modifiers={[font({ size: 12 })]}>
          {short > 0 ? `${short} items low or out` : 'Stock OK'}
        </Text>
      </VStack>
    );
  }

  if (!props.signedIn) {
    return (
      <VStack modifiers={[containerBackground(bg, 'widget'), widgetURL('pockethome://today')]}>
        <Text modifiers={[font({ family: 'Silkscreen-Regular', size: 14 }), foregroundStyle(mint)]}>
          Pocket Home
        </Text>
        <Text modifiers={[font({ size: 13 }), foregroundStyle(text)]}>
          Sign in to see your home.
        </Text>
      </VStack>
    );
  }

  const alertCount = family === 'systemSmall' ? 1 : family === 'systemMedium' ? 3 : 6;
  return (
    <VStack
      alignment="leading"
      spacing={6}
      modifiers={[containerBackground(bg, 'widget'), widgetURL('pockethome://today')]}>
      <HStack>
        <Text modifiers={[font({ family: 'Silkscreen-Regular', size: 13 }), foregroundStyle(mint)]}>
          Today
        </Text>
        <Spacer />
        <Text
          modifiers={[
            font({ size: 11 }),
            foregroundStyle(muted),
          ]}>{`Updated ${props.updated}`}</Text>
      </HStack>
      {props.next ? (
        <VStack alignment="leading" spacing={1}>
          <Text
            modifiers={[
              font({ size: 11 }),
              foregroundStyle(muted),
            ]}>{`Next · ${props.next.time}`}</Text>
          <Text
            modifiers={[
              font({ size: 15, weight: 'semibold' }),
              foregroundStyle(text),
              lineLimit(2),
            ]}>
            {props.next.title}
          </Text>
        </VStack>
      ) : (
        <Text modifiers={[font({ size: 13 }), foregroundStyle(muted)]}>
          Nothing else due today.
        </Text>
      )}
      {props.airing ? (
        <Text
          modifiers={[
            font({ size: 12 }),
            foregroundStyle(cyan),
          ]}>{`Air the rooms ${props.airing.time}–${props.airing.until}`}</Text>
      ) : null}
      {props.alerts.slice(0, alertCount).map((a) => (
        <HStack key={a.name} spacing={6}>
          {a.image ? (
            <Image uiImage={a.image} modifiers={[frame({ width: 24, height: 24 })]} />
          ) : null}
          <Text
            modifiers={[
              font({ size: 11, weight: 'bold' }),
              foregroundStyle(a.level === 'out' ? danger : a.level === 'low' ? peach : cyan),
            ]}>
            {a.level === 'out' ? 'Out' : a.level === 'low' ? 'Low' : 'Soon'}
          </Text>
          <Text modifiers={[font({ size: 13 }), foregroundStyle(text), lineLimit(1)]}>
            {a.name}
          </Text>
        </HStack>
      ))}
      <Spacer />
      {family === 'systemSmall' ? null : (
        <Text
          modifiers={[
            font({ size: 11 }),
            foregroundStyle(muted),
            padding({ top: 2 }),
          ]}>{`${props.out} out · ${props.low} low`}</Text>
      )}
    </VStack>
  );
};

export default createWidget<IosWidgetProps>('PocketToday', PocketToday);
