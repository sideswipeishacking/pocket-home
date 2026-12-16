/**
 * App entry. Background handlers (Android widget task, notification actions) must be registered
 * at module scope, before the router mounts, so they also run when the app starts headless.
 */
import 'expo-router/entry';

import './src/background';
