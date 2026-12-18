/**
 * The layer that draws FX (see fx.ts for the API): pixel particles, floating XP and the level-up
 * card. Mounted once above the navigator in app/_layout.tsx. It never takes touches and is hidden
 * from screen readers (fx announces what matters instead).
 */
import { useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { useDbQuery } from '@/db/useDbQuery';
import { useAuthStore } from '@/features/auth/session-store';
import { readSettings } from '@/features/household/context';
import { resetSfxCache } from '@/features/rewards/sfx';
import { LevelUpCelebration } from '@/features/rewards/ui/LevelUpCelebration';
import { useReduceMotion } from '@/lib/motion';
import { currentUserId } from '@/lib/user';

import { setFxPrefs, subscribeFx, useFxReduceMotion, type FxEvent } from './fx';
import { ParticleCanvas } from './ParticleCanvas';
import { FILL } from './motion';
import { useParticlePool } from './particles';
import { XP_LABEL_MS, XpLabel } from './XpLabel';

type Label = { id: number; amount: number; x: number; y: number };
const MAX_LABELS = 6;
let nextId = 1;

/** Publishes the signed-in household's motion and XP settings to the fx module. */
function PrefsBridge() {
  const reduceMotion = useReduceMotion();
  const xpEnabled = useDbQuery(
    () => readSettings(currentUserId()).xp_enabled,
    ['household_settings'],
    [],
  );
  useEffect(() => {
    setFxPrefs({ reduceMotion, xpEnabled });
  }, [reduceMotion, xpEnabled]);
  useEffect(() => {
    resetSfxCache();
    return () => setFxPrefs({ reduceMotion: null, xpEnabled: true });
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
        if (!reduceMotion) particles.burst(event.x, event.y, event.colour, event.count);
        break;
      case 'confetti':
        if (!reduceMotion) particles.confetti(width);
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
