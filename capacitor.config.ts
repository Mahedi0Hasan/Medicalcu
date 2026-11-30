import type { CapacitorConfig } from '@capacitor/cli'

// Android build: npm run build && npx cap add android && npx cap sync android && npx cap open android
const config: CapacitorConfig = {
  appId: 'bd.medicinecalculator.app',
  appName: 'Medicine Calculator BD',
  webDir: 'dist',
  android: { allowMixedContent: false },
}

export default config
