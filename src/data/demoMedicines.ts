/**
 * DEMO DATA — FICTIONAL.
 *
 * These entries exist only so the app can be tried without an API key.
 * Brand names and manufacturers are invented ("Demo…"), and the prices are
 * placeholders that do NOT reflect any real market price in Bangladesh.
 * Every entry carries source: 'demo' and the UI labels it as such.
 */
import type { Medicine } from '../types'

const d = (
  id: string, brandName: string, genericName: string, strength: string,
  dosageForm: string, packSize: string, pricePaisa: number,
): Medicine => ({
  id: `demo-${id}`, brandName, genericName, strength, dosageForm,
  manufacturer: 'Demo Pharma (fictional)', packSize, pricePaisa,
  source: 'demo', verifiedAt: null,
})

export const DEMO_MEDICINES: Medicine[] = [
  d('1', 'DemoPara', 'Paracetamol', '500 mg', 'Tablet', '10 tablets (1 strip)', 1000),
  d('2', 'DemoPara Syrup', 'Paracetamol', '120 mg/5 ml', 'Syrup', '60 ml bottle', 3500),
  d('3', 'DemoOme', 'Omeprazole', '20 mg', 'Capsule', '10 capsules (1 strip)', 5000),
  d('4', 'DemoCef', 'Cefixime', '200 mg', 'Capsule', '6 capsules', 21000),
  d('5', 'DemoMet', 'Metformin Hydrochloride', '500 mg', 'Tablet', '10 tablets (1 strip)', 4000),
  d('6', 'DemoAmlo', 'Amlodipine', '5 mg', 'Tablet', '10 tablets (1 strip)', 6000),
  d('7', 'DemoCet', 'Cetirizine Hydrochloride', '10 mg', 'Tablet', '10 tablets (1 strip)', 2500),
  d('8', 'DemoAzi', 'Azithromycin', '500 mg', 'Tablet', '3 tablets', 10500),
  d('9', 'DemoSal', 'Salbutamol', '100 mcg/puff', 'Inhaler', '200 puffs', 25050),
  d('10', 'DemoORS', 'Oral Rehydration Salts', '10.25 g', 'Powder', '1 sachet', 625),
]
