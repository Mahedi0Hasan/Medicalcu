// Renders public/favicon.svg into the PNG icons used by the PWA manifest and Android.
// Usage: node scripts/generate-icons.mjs   (uses the Playwright Chromium)
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
import { readFileSync } from 'node:fs'

const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8')
const maskable = svg.replace('rx="16"', 'rx="0"').replace('<path', '<g transform="translate(6.4 6.4) scale(.8)"><path').replace('</svg>', '</g></svg>')
  .replace('<rect x="14"', '<g transform="translate(6.4 6.4) scale(.8)"><rect x="14"').replace(/<\/g><\/svg>$/, '</g></g></svg>')
const targets = [
  ['icon-192.png', 192, svg], ['icon-512.png', 512, svg],
  ['maskable-512.png', 512, maskable], ['apple-touch-icon.png', 180, maskable],
]
const browser = await chromium.launch()
const page = await browser.newPage()
for (const [name, size, src] of targets) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<html><body style="margin:0;background:transparent">${src.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`)
  await page.screenshot({ path: new URL(`../public/icons/${name}`, import.meta.url).pathname, omitBackground: true })
  console.log('wrote', name)
}
await browser.close()
