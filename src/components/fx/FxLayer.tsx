/**
 * The layer that draws FX (see fx.ts for the API): pixel particles, floating XP and the level-up
 * card. Mounted once above the navigator in app/_layout.tsx. It never takes touches and is hidden
 * from screen readers (fx announces what matters instead).
 */
import { useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { useAuthStore } from '@/features/auth/session-store';
import { resetSfxCache } from '@/features/rewards/sfx';
import { LevelUpCelebration } from '@/features/rewards/ui/LevelUpCelebration';
import { useFeatures } from '@/features/modules/useFeatures';
import { useReduceMotion } from '@/lib/motion';

import { fxPrefs, setFxPrefs, subscribeFx, useFxReduceMotion, type FxEvent } from './fx';
import { DEFAULT_FX_PREFS } from './prefs';
import { ParticleCanvas } from './ParticleCanvas';
import { FILL } from './motion';
import { useParticlePool } from './particles';
import { XP_LABEL_MS, XpLabel } from './XpLabel';

type Label = { id: number; amount: number; x: number; y: number };
const MAX_LABELS = 6;
let nextId = 1;

/** Publishes the signed-in household's motion, XP, vibration and celebration choices to fx. */
function PrefsBridge() {
  const reduceMotion = useReduceMotion();
  const { on } = useFeatures();
  const { xp: xpEnabled, haptics, celebrations } = on;
  useEffect(() => {
    setFxPrefs({ reduceMotion, xpEnabled, haptics, celebrations });
  }, [reduceMotion, xpEnabled, haptics, celebrations]);
  useEffect(() => {
    resetSfxCache();
    return () => setFxPrefs(DEFAULT_FX_PREFS);
  }, []);
  return null;
}

export function FxLayer() {
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  const reduceMotion = useFxReduceMotion();
  const { width, height } = useWindowDimensions();
  const particles = useParticlePool();
  const [labels, setLabels] = useState<Label[]>([]);
  const [levelUp, setLevelUp] = useState<{ level: number; key: number } | null>(null);

  const onEvent = useEffectEvent((event: FxEvent) => {
    switch (event.type) {
      case 'burst':
        if (!reduceMotion && fxPrefs().celebrations) {
          particles.burst(event.x, event.y, event.colour, event.count);
        }
        break;
      case 'confetti':
        if (!reduceMotion && fxPrefs().celebrations) particles.confetti(width);
        break;
      case 'xp': {
        const label: Label = {
          id: nextId++,
          amount: event.amount,
          x: event.x ?? width / 2,
          y: event.y ?? Math.min(height * 0.28, 220),
        };
        setLabels((list) => [...list.slice(-(MAX_LABELS - 1)), label]);
        setTimeout(
          () => setLabels((list) => list.filter((l) => l.id !== label.id)),
          XP_LABEL_MS + 50,
        );
        break;
      }
      case 'levelUp':
        setLevelUp({ level: event.level, key: nextId++ });
        if (!reduceMotion) particles.confetti(width);
        break;
    }
  });

  useEffect(() => subscribeFx((event) => onEvent(event)), []);

  return (
    <View
      style={styles.fill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      {signedIn ? <PrefsBridge /> : null}
      {particles.active ? <ParticleCanvas {...particles} /> : null}
      {labels.map((l) => (
        <XpLabel key={l.id} amount={l.amount} x={l.x} y={l.y} reduceMotion={reduceMotion} />
      ))}
      {levelUp ? (
        <LevelUpCelebration
          key={levelUp.key}
          level={levelUp.level}
          reduceMotion={reduceMotion}
          onDone={() => setLevelUp(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...FILL, pointerEvents: 'none' },
});
