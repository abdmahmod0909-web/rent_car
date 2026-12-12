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
  },
};
export default config;
