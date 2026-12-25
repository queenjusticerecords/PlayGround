import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const runtime = join(process.env.HOME, '.local/share/omgithub-playwright')
const require = createRequire(join(runtime, 'package.json'))
const { chromium } = require('playwright')
const config = JSON.parse(await (await import('node:fs/promises')).readFile(
  join(runtime, process.platform === 'darwin' ? 'metal.json' : 'linux.json'), 'utf8'
))
const url = process.env.CAPTURE_URL
const output = process.env.CAPTURE_DIR
if (!url || !output) throw new Error('Set CAPTURE_URL and CAPTURE_DIR.')
new URL(url)
mkdirSync(output, { recursive: true })
if (process.platform === 'linux') {
  const { readFile } = await import('node:fs/promises')
  process.env.DISPLAY ||= `:${(await readFile(join(runtime, 'display'), 'utf8')).trim()}`
}

const transient = error => Object.assign(error, { exitCode: 75 })
let browser
let exitCode = 0
try {
  browser = await chromium.launch({ ...config.browser.launchOptions, timeout: 30000 }).catch(transient)
  for (const [name, width, height] of [['desktop', 1280, 800], ['mobile', 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 }).catch(transient)
    page.setDefaultTimeout(30000)
    const defects = []
    page.on('pageerror', error => defects.push(`Page error: ${error.message}`))
    page.on('response', response => {
      if (response.status() >= 400 && new URL(response.url()).origin === new URL(url).origin) {
        defects.push(`HTTP ${response.status()}: ${response.url()}`)
      }
    })
    let response
    try {
      response = await page.goto(url, { waitUntil: 'load', timeout: 45000 })
    } catch (error) {
      throw transient(error)
    }
    if (!response?.ok()) {
      const status = response?.status()
      throw Object.assign(new Error(`HTTP ${status ?? 'navigation failure'} loading ${url}`), {
        exitCode: !status || [408, 429, 500, 502, 503, 504].includes(status) ? 75 : 1,
      })
    }
    await page.locator(process.env.CAPTURE_READY_SELECTOR || 'body').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.fonts.status === 'loaded')
    await page.waitForFunction(() => {
      const body = document.body
      return Boolean(body && (body.innerText.trim() || body.querySelector('canvas, img, svg, video')))
    }, { timeout: 15000 })
    await page.waitForTimeout(500)
    if (defects.length) throw new Error(defects.join('\n'))
    await page.screenshot({ path: join(output, `final-${name}.png`), timeout: 30000 })
    console.log(`Saved ${join(output, `final-${name}.png`)}`)
    await page.close()
  }
} catch (error) {
  console.error(error)
  exitCode = error.exitCode || 1
} finally {
  try { await browser?.close() }
  catch (error) { console.error(error); exitCode ||= 75 }
}
process.exitCode = exitCode
