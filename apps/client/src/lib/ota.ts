/**
 * Over-the-air (hot) updates for the native apps. On launch/resume we ask the API for a newer, compatible web bundle,
 * download it (sha256-verified), and let the updater switch to it the next time the app is backgrounded/reopened.
 * If the new bundle never calls notifyAppReady() the plugin rolls back to the previous one automatically.
 * Web/PWA builds don't use this (the service worker updates them).
 */
import { Capacitor } from '@capacitor/core';
import { API_BASE } from './api';

declare const __APP_VERSION__: string;
const norm = (v: string) => { const p = v.split(/[.-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0); while (p.length < 3) p.push(0); return p.join('.'); };
let lastCheck = 0;

export async function checkForUpdate(force = false): Promise<'none' | 'downloaded'> {
  if (!Capacitor.isNativePlatform()) return 'none';
  if (!force && Date.now() - lastCheck < 15 * 60_000) return 'none';
  lastCheck = Date.now();
  try {
    const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
    const cur = await CapacitorUpdater.current();
    const current = cur.bundle.version === 'builtin' ? __APP_VERSION__ : cur.bundle.version;
    const q = new URLSearchParams({ platform: Capacitor.getPlatform(), current: norm(current), native: norm(cur.native) });
    const r = await fetch(`${API_BASE}/app-updates/latest?${q}`);
    if (!r.ok) return 'none';
    const u = await r.json();
    if (!u.update) return 'none';
    const bundle = await CapacitorUpdater.download({ url: u.url, version: u.version, checksum: u.checksum });
    await CapacitorUpdater.next({ id: bundle.id }); // applied on next background → foreground / restart
    return 'downloaded';
  } catch (e) {
    console.warn('[ota] update check failed', e); // never block the app because of an update problem
    return 'none';
  }
}

export async function initOta() {
  if (!Capacitor.isNativePlatform()) return;
  const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
  await CapacitorUpdater.notifyAppReady(); // tells the updater this bundle booted fine (otherwise it rolls back)
  void checkForUpdate(true);
  const { App } = await import('@capacitor/app');
  void App.addListener('resume', () => void checkForUpdate());
}
