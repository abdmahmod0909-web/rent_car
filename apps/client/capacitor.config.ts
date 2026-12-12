import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rentgo.app',
  appName: 'Rentee',
  webDir: 'dist',
  // CAP_DEV=1 (debug builds against a plain-http dev API): allow cleartext traffic. Never ship with it.
  server: { androidScheme: 'https', ...(process.env.CAP_DEV ? { cleartext: true } : {}) },
  android: { allowMixedContent: !!process.env.CAP_DEV },
  plugins: {
    PushNotifications: { presentationOptions: ['badge', 'sound', 'alert'] },
    Keyboard: { resize: 'body' },
    // OTA is driven manually from src/lib/ota.ts (our own API), so the plugin's built-in auto-update is off.
    CapacitorUpdater: { autoUpdate: false, resetWhenUpdate: true, appReadyTimeout: 15000 },
  },
};
export default config;
