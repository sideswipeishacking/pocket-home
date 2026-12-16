import type { WidgetTaskHandlerProps } from 'react-native-android-widget';

import { safeSnapshot } from '../snapshot';
import { renderAndroidWidget } from './widgets';

/** Runs headless when Android asks a widget to draw (added, resized, every 30 min). */
export async function widgetTaskHandler({
  widgetInfo,
  widgetAction,
  renderWidget,
}: WidgetTaskHandlerProps) {
  if (widgetAction === 'WIDGET_DELETED') return;
  try {
    renderWidget(
      renderAndroidWidget(
        widgetInfo.widgetName,
        safeSnapshot(),
        widgetInfo.width,
        widgetInfo.height,
      ),
    );
  } catch (error) {
    if (__DEV__) console.warn('Widget render failed', widgetInfo.widgetName, error);
    throw error;
  }
}
