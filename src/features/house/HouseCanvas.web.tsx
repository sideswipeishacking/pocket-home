import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { PixelCanvas } from '@/sprites/PixelCanvas';

import type { HouseCanvasProps } from './HouseCanvas.types';
import { layerMotion } from './motion';
import type { SceneLayer } from './scene';

/**
 * The dollhouse on the web: crisp SVG layers. The sky and house are static SVGs; each animated
 * layer is its own SVG in an Animated.View moved and faded by the scene clock.
 */
function HouseCanvasImpl({ layout, sky, house, time }: HouseCanvasProps) {
  const { unit, width, height } = layout;
  const size = { width: width * unit, height: height * unit };
  const common = { width, height, unit };
  return (
    <View style={size} pointerEvents="none" aria-hidden>
      <PixelCanvas rects={sky.rects} {...common} style={StyleSheet.absoluteFill} />
      {sky.layers.map((layer) => (
        <MovingLayer key={layer.key} layer={layer} time={time} {...common} />
      ))}
      <PixelCanvas rects={house.rects} {...common} style={StyleSheet.absoluteFill} />
      {house.layers.map((layer) => (
        <MovingLayer key={layer.key} layer={layer} time={time} {...common} />
      ))}
    </View>
  );
}

function MovingLayer({
  layer,
  time,
  width,
  height,
  unit,
}: {
  layer: SceneLayer;
  time: SharedValue<number>;
  width: number;
  height: number;
  unit: number;
}) {
  const { motion, strength } = layer;
  const style = useAnimatedStyle(() => {
    const m = layerMotion(motion, time.get(), strength);
    return { opacity: m.o, transform: [{ translateX: m.x * unit }, { translateY: m.y * unit }] };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <PixelCanvas rects={layer.rects} width={width} height={height} unit={unit} />
    </Animated.View>
  );
}

export const HouseCanvas = memo(HouseCanvasImpl);
