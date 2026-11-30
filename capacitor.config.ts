import type { CapacitorConfig } from '@capacitor/cli'

// Android build: npm run build && npx cap add android && npx cap sync android && npx cap open android
const config: CapacitorConfig = {
  appId: 'bd.medicalcu.app',
  appName: 'Medicalcu',
  webDir: 'dist',
  android: { allowMixedContent: false },
}

export default config
