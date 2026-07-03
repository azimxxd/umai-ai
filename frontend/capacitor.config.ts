import type { CapacitorConfig } from '@capacitor/cli';

// No server.url — the app ships the static bundle from `out/`.
// The API endpoint is baked in at build time via NEXT_PUBLIC_API_URL.
const config: CapacitorConfig = {
  appId: 'kz.umai.app',
  appName: 'Umai.AI',
  webDir: 'out',
  plugins: {
    SplashScreen: {
      backgroundColor: '#7c3aed',
      launchShowDuration: 1500,
      launchAutoHide: true,
      showSpinner: false,
    },
    StatusBar: {
      backgroundColor: '#7c3aed',
      style: 'LIGHT',
    },
  },
};

export default config;
