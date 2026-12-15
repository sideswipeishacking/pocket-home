import { useWindowDimensions } from 'react-native';

import { breakpoints } from '@/theme';

export type LayoutClass = 'phone' | 'tablet' | 'wide';

/**
 * Layout class from the current window, not the device model, so split view on
 * iPad and freeform windows on Android tablets get the layout that fits.
 */
export function useLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  const layout: LayoutClass =
    width >= breakpoints.wide ? 'wide' : width >= breakpoints.tablet ? 'tablet' : 'phone';
  return {
    width,
    height,
    fontScale,
    layout,
    isTabletLayout: layout !== 'phone',
    isLandscape: width > height,
  };
}
