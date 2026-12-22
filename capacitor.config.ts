import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.inkstock.manager',
  appName: 'Printer Ink Stock Manager',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#FFFFFF',
    buildOptions: {
      releaseType: 'APK',
    },
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0F2942',
      overlaysWebView: false,
    },
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
    },
  },
};

export default config;
