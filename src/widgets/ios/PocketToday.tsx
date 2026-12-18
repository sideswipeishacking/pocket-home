/**
 * iOS "Today" widget (WidgetKit via expo-widgets). A 'widget' function is serialised and stored
 * by the app at runtime (so an app update also updates the layout); it may only use its props,
 * the environment and @expo/ui: no helpers or constants from this file. Read-only; taps open
 * pockethome://today.
 *
 * Images are pixel sprites written at 96 px: every Image is `resizable()` and framed, or SwiftUI
 * draws it at its pixel size (96 pt) over the text next to it.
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

const PocketToday = (props: IosWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const bg = '#0E1430';
  const card = '#1A2352';
  const text = '#FFF3E2';
  const muted = '#A9B2D6';
  const mint = '#6FE3C4';
  const cyan = '#57C8F2';
  const peach = '#FFB27A';
  const danger = '#FF7A8A';
  const wide = 1000; // a flexible frame up to this fills the space it is offered
  const family = env.widgetFamily ?? 'systemSmall';
  const short = props.low + props.out;
  const stockLine =
    props.out > 0
      ? `${props.out} out · ${props.low} low`
      : props.low > 0
        ? `${props.low} running low`
        : 'Stock looks good';
  const stockColour = props.out > 0 ? danger : props.low > 0 ? peach : mint;
  const levelColour = (level: string) =>
    level === 'out' ? danger : level === 'low' ? peach : cyan;
  const levelWord = (level: string) => (level === 'out' ? 'Out' : level === 'low' ? 'Low' : 'Soon');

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
      <VStack
        alignment="leading"
        spacing={4}
        modifiers={[containerBackground(bg, 'widget'), widgetURL('pockethome://today')]}>
        <Text modifiers={[font({ size: 13, weight: 'heavy' }), foregroundStyle(mint)]}>
          POCKET HOME
        </Text>
        <Text modifiers={[font({ size: 13 }), foregroundStyle(text)]}>
          Sign in to see your home.
        </Text>
      </VStack>
    );
  }

  const header = (
    <HStack spacing={6}>
      <Text modifiers={[font({ size: 12, weight: 'heavy' }), foregroundStyle(mint)]}>TODAY</Text>
      <Spacer />
      <Text modifiers={[font({ size: 10 }), foregroundStyle(muted)]}>{props.updated}</Text>
    </HStack>
  );

  // Straight to the scanner (deep link), so scanning is one tap from the home screen.
  const scanPill = (
    <Link destination="pockethome://checkout">
      <HStack
        spacing={4}
        modifiers={[padding({ horizontal: 10, vertical: 5 }), background(mint, shapes.capsule())]}>
        <Text modifiers={[font({ size: 11, weight: 'heavy' }), foregroundStyle(bg)]}>SCAN</Text>
      </HStack>
    </Link>
  );

  const nextBlock = props.next ? (
    <VStack alignment="leading" spacing={2}>
      <Text
        modifiers={[
          font({ size: 11, weight: 'semibold' }),
          foregroundStyle(muted),
        ]}>{`Next · ${props.next.time}`}</Text>
      <Text
        modifiers={[
          font({ size: family === 'systemSmall' ? 16 : 17, weight: 'bold' }),
          foregroundStyle(text),
          lineLimit(2),
          minimumScaleFactor(0.8),
        ]}>
        {props.next.title}
      </Text>
    </VStack>
  ) : (
    <VStack alignment="leading" spacing={2}>
      <Text modifiers={[font({ size: 11, weight: 'semibold' }), foregroundStyle(muted)]}>
        Tasks
      </Text>
      <Text modifiers={[font({ size: 16, weight: 'bold' }), foregroundStyle(text)]}>
        All done today
      </Text>
    </VStack>
  );

  const airingLine = props.airing ? (
    <Text
      modifiers={[
        font({ size: 11, weight: 'semibold' }),
        foregroundStyle(cyan),
        lineLimit(1),
        minimumScaleFactor(0.8),
      ]}>{`Air the rooms ${props.airing.time}–${props.airing.until}`}</Text>
  ) : null;

  const sprite = (uri: string | null, size: number) =>
    uri ? (
      <Image
        uiImage={uri}
        modifiers={[
          resizable(),
          aspectRatio({ contentMode: 'fit' }),
          frame({ width: size, height: size }),
        ]}
      />
    ) : null;

  if (family === 'systemSmall') {
    const first = props.alerts[0];
    return (
      <VStack
        alignment="leading"
        spacing={4}
        modifiers={[containerBackground(bg, 'widget'), widgetURL('pockethome://today')]}>
        {header}
        <Spacer />
        {nextBlock}
        <Spacer />
        <HStack spacing={6}>
          {first ? sprite(first.image, 26) : null}
          <Text
            modifiers={[
              font({ size: 12, weight: 'bold' }),
              foregroundStyle(stockColour),
              lineLimit(1),
              minimumScaleFactor(0.8),
            ]}>
            {stockLine}
          </Text>
        </HStack>
      </VStack>
    );
  }

  const rows = family === 'systemMedium' ? 3 : 6;
  const imageSize = family === 'systemMedium' ? 24 : 30;
  const alertList = (
    <VStack
      alignment="leading"
      spacing={family === 'systemMedium' ? 5 : 8}
      modifiers={[
        padding({ all: 8 }),
        frame({ maxWidth: wide, maxHeight: wide, alignment: 'topLeading' }),
        background(card, shapes.roundedRectangle({ cornerRadius: 14 })),
      ]}>
      <Text modifiers={[font({ size: 10, weight: 'heavy' }), foregroundStyle(muted)]}>
        {short > 0 ? 'RUNNING LOW' : 'STOCK'}
      </Text>
      {props.alerts.length === 0 ? (
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(mint)]}>
          All stocked up
        </Text>
      ) : null}
      {props.alerts.slice(0, rows).map((a) => (
        <HStack key={a.name} spacing={7}>
          {sprite(a.image, imageSize)}
          <VStack alignment="leading" spacing={0}>
            <Text
              modifiers={[
                font({ size: 12, weight: 'semibold' }),
                foregroundStyle(text),
                lineLimit(1),
              ]}>
              {a.name}
            </Text>
            <Text
              modifiers={[
                font({ size: 10, weight: 'bold' }),
                foregroundStyle(levelColour(a.level)),
              ]}>
              {levelWord(a.level)}
            </Text>
          </VStack>
          <Spacer />
        </HStack>
      ))}
    </VStack>
  );

  if (family === 'systemMedium') {
    return (
      <HStack
        spacing={10}
        modifiers={[containerBackground(bg, 'widget'), widgetURL('pockethome://today')]}>
        <VStack
          alignment="leading"
          spacing={4}
          modifiers={[frame({ maxWidth: wide, maxHeight: wide, alignment: 'topLeading' })]}>
          <Text modifiers={[font({ size: 12, weight: 'heavy' }), foregroundStyle(mint)]}>
            TODAY
          </Text>
          <Spacer />
          {nextBlock}
          {airingLine}
          <Spacer />
          {scanPill}
        </VStack>
        {alertList}
      </HStack>
    );
  }

  return (
    <VStack
      alignment="leading"
      spacing={10}
      modifiers={[containerBackground(bg, 'widget'), widgetURL('pockethome://today')]}>
      {header}
      <VStack
        alignment="leading"
        spacing={4}
        modifiers={[
          padding({ all: 10 }),
          frame({ maxWidth: wide, alignment: 'leading' }),
          background(card, shapes.roundedRectangle({ cornerRadius: 14 })),
        ]}>
        {nextBlock}
        {airingLine}
      </VStack>
      {alertList}
      <HStack>
        <Text modifiers={[font({ size: 11, weight: 'bold' }), foregroundStyle(stockColour)]}>
          {stockLine}
        </Text>
        <Spacer />
        {scanPill}
      </HStack>
    </VStack>
  );
};

export default createWidget<IosWidgetProps>('PocketToday', PocketToday);
