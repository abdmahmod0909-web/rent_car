/**
 * Thin wrappers over Capacitor plugins with browser fallbacks, so the same code runs on web, Android and iOS.
 */
import { Capacitor } from '@capacitor/core';

export const isNative = () => Capacitor.isNativePlatform();

export interface Fix { lat: number; lng: number; accuracy?: number; at: number }

export async function currentPosition(): Promise<Fix> {
  if (isNative()) {
    const { Geolocation } = await import('@capacitor/geolocation');
    await Geolocation.requestPermissions();
    const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15_000 });
    return { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: p.timestamp };
  }
  return new Promise((res, rej) =>
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: p.timestamp }),
      rej, { enableHighAccuracy: true, timeout: 15_000 },
    ),
  );
}

/** Live-only camera (no gallery): native camera on devices, getUserMedia on the web. Returns a JPEG Blob. */
export async function captureLivePhoto(video?: HTMLVideoElement | null): Promise<Blob> {
  if (isNative()) {
    const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera');
    const p = await Camera.getPhoto({ quality: 85, resultType: CameraResultType.DataUrl, source: CameraSource.Camera, saveToGallery: false, correctOrientation: true });
    return await (await fetch(p.dataUrl!)).blob();
  }
  if (!video) throw new Error('Camera not ready');
  const c = document.createElement('canvas');
  c.width = video.videoWidth; c.height = video.videoHeight;
  c.getContext('2d')!.drawImage(video, 0, 0);
  return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Capture failed'))), 'image/jpeg', 0.88));
}

/**
 * Background tracking for ACTIVE rentals. Native: background-geolocation plugin (needs "Always" permission).
 * Web: foreground watchPosition only (browsers cannot track in the background) — the UI says so.
 */
export async function startTracking(onFix: (f: Fix) => void): Promise<() => void> {
  if (isNative()) {
    const { registerPlugin } = await import('@capacitor/core');
    const BG = registerPlugin<any>('BackgroundGeolocation');
    const id = await BG.addWatcher(
      { backgroundMessage: 'Rentee is tracking this rental while it is active.', backgroundTitle: 'Rental tracking active', requestPermissions: true, stale: false, distanceFilter: 25 },
      (loc: any, err: any) => { if (!err && loc) onFix({ lat: loc.latitude, lng: loc.longitude, accuracy: loc.accuracy, at: loc.time ?? Date.now() }); },
    );
    return () => BG.removeWatcher({ id });
  }
  const id = navigator.geolocation.watchPosition(
    (p) => onFix({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: p.timestamp }),
    () => undefined, { enableHighAccuracy: true },
  );
  return () => navigator.geolocation.clearWatch(id);
}

/** True when android/app/google-services.json was present at build time (see vite.config.ts). */
declare const __ANDROID_PUSH__: boolean;

export async function registerPush(send: (token: string, platform: string) => Promise<unknown>) {
  if (!isNative()) return;
  // Without google-services.json Firebase is never initialised and register() crashes the Android app.
  if (Capacitor.getPlatform() === 'android' && !__ANDROID_PUSH__) return;
  const { PushNotifications } = await import('@capacitor/push-notifications');
  const perm = await PushNotifications.requestPermissions();
  if (perm.receive !== 'granted') return;
  // Listen first: the token can arrive as soon as register() is called. The API expects ANDROID / IOS in capitals.
  await PushNotifications.removeAllListeners();
  await PushNotifications.addListener('registration', (t) => { send(t.value, Capacitor.getPlatform().toUpperCase()).catch((e) => console.error('Push: could not save the device token', e)); });
  await PushNotifications.addListener('registrationError', (e) => console.error('Push: registration failed', e.error));
  await PushNotifications.register();
}

/** Match the native status bar to the app theme. */
export async function syncStatusBar(dark: boolean) {
  if (!isNative()) return;
  const { StatusBar, Style } = await import('@capacitor/status-bar');
  await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
  if (Capacitor.getPlatform() === 'android') await StatusBar.setBackgroundColor({ color: dark ? '#09090b' : '#ffffff' });
}

/** Android hardware back button → history back (exit on root). Call once at startup. */
export async function setupBackButton(back: () => boolean) {
  if (!isNative()) return;
  const { App } = await import('@capacitor/app');
  App.addListener('backButton', () => { if (!back()) void App.exitApp(); });
}
