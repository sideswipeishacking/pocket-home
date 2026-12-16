import { useEffect, useState, type ComponentRef } from 'react';
import { Keyboard, LayoutAnimation, Platform, View, type KeyboardEvent } from 'react-native';

/**
 * Bottom padding that keeps a view's content clear of the software keyboard.
 *
 * Pocket Home draws edge to edge, so Android no longer shrinks the window when the keyboard opens.
 * KeyboardAvoidingView measures itself relative to its parent, which under-pads any screen pushed
 * below a native header by the header's height. This measures the view's real position in the
 * window when the keyboard appears and pads by exactly the overlap.
 *
 * Pass `ref` (a callback ref) to a view that fills the area to protect and apply `inset` as its
 * paddingBottom: the padding sits inside the view, so it never changes the frame being measured.
 */
export function useKeyboardInset() {
  // A callback ref held in state, so the effect re-subscribes if the view is ever replaced.
  const [node, setNode] = useState<ComponentRef<typeof View> | null>(null);
  const [inset, setInset] = useState(0);

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const animate = (event: KeyboardEvent) => {
      // iOS reports the keyboard's own animation; following it keeps content moving in step.
      if (ios && event.duration > 0) {
        LayoutAnimation.configureNext({
          duration: event.duration,
          update: { duration: event.duration, type: LayoutAnimation.Types.keyboard },
        });
      }
    };
    const onShow = (event: KeyboardEvent) => {
      const keyboardTop = event.endCoordinates.screenY;
      node?.measureInWindow((_x, y, _width, height) => {
        const overlap = Math.max(0, Math.round(y + height - keyboardTop));
        animate(event);
        setInset(overlap);
      });
    };
    const onHide = (event: KeyboardEvent) => {
      animate(event);
      setInset(0);
    };
    const subscriptions = [
      Keyboard.addListener(ios ? 'keyboardWillChangeFrame' : 'keyboardDidShow', onShow),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', onHide),
    ];
    return () => subscriptions.forEach((s) => s.remove());
  }, [node]);

  return { ref: setNode, inset };
}
