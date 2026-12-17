/**
 * Caps how many Gradle tasks run at once when POCKETHOME_GRADLE_MAX_WORKERS is set (eas.json sets
 * it for cloud Android builds). Each native library compiles with all CPU cores, so several
 * libraries compiling side by side (Skia, Reanimated, llama.rn) ran the 16 GB builder out of
 * memory in build 1bf4edf2. Local builds are left alone.
 */
const { withGradleProperties } = require('expo/config-plugins');

module.exports = function withGradleWorkers(config) {
  const max = process.env.POCKETHOME_GRADLE_MAX_WORKERS;
  if (!max) return config;
  return withGradleProperties(config, (c) => {
    c.modResults = c.modResults.filter(
      (p) => !(p.type === 'property' && p.key === 'org.gradle.workers.max'),
    );
    c.modResults.push({ type: 'property', key: 'org.gradle.workers.max', value: String(max) });
    return c;
  });
};
