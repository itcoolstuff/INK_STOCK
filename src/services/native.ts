import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';

/**
 * Configure Android native status bar colors and safe viewport handling.
 * Safe no-op in standard web browsers.
 */
export async function configureNativeUI(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setBackgroundColor({ color: '#0F2942' });
    await StatusBar.setStyle({ style: Style.Dark });
  } catch {
    // Some Android OEM skins or API 35/36 edge-to-edge defaults ignore setBackgroundColor.
  }
}

/**
 * Register a native Android hardware back button listener.
 * Returns a cleanup function.
 */
export function registerBackButtonHandler(onBack: () => boolean): () => void {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  let removed = false;
  let handlePromise: Promise<{ remove: () => Promise<void> }> | null = null;

  handlePromise = CapApp.addListener('backButton', () => {
    const handled = onBack();
    if (!handled) {
      void CapApp.minimizeApp();
    }
  });

  return () => {
    if (removed) return;
    removed = true;
    void handlePromise?.then((h) => h.remove());
  };
}
