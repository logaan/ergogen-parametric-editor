import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = new URL('../src/templates/previews/', import.meta.url)
const board = 'svg.board-drawing:not([data-flipped])'
const cards = '.gallery-card[data-name]'
const captureStyles = `
  html, body { background: transparent !important; overflow: hidden; }
  #root:has(~ .thumbnail-capture) { display: none !important; }
  .thumbnail-capture { position: fixed; top: 0; left: 0; display: block; }
  .thumbnail-capture * { pointer-events: none !important; }
  .thumbnail-capture :is(.helper-target, .pcb-center-target, .key-handles) { display: none; }
`

async function launchBrowser() {
  try {
    return await chromium.launch({ channel: 'chrome' })
  } catch {
    return chromium.launch()
  }
}

async function capture(page, home, name) {
  const visit = new URL(home)
  visit.searchParams.set('thumbnail', name)
  await page.goto(visit.href)
  await page.locator(`${cards}[data-name=${JSON.stringify(name)}]`).click()
  const status = page.locator(
    'footer[data-render-state="ready"], footer[data-render-state="error"], .gallery-error',
  )
  if ((await status.getAttribute('data-render-state')) !== 'ready')
    throw Error(`${name}: ${await status.textContent()}`)

  const drawing = page.locator(board)
  await page.addStyleTag({ content: captureStyles })
  await page.evaluate(() => document.fonts.ready)
  const clip = await drawing.evaluate((source) => {
    const active = source.querySelector('[data-active-board] > [data-board-content]')
    if (!active) throw Error('Board geometry was not rendered')
    const thumbnail = source.cloneNode(false)
    const parent = active.parentElement.cloneNode(false)
    parent.append(active.cloneNode(true))
    thumbnail.append(source.querySelector('defs'), parent)
    thumbnail.classList.add('thumbnail-capture')
    thumbnail.setAttribute('aria-hidden', 'true')
    document.body.append(thumbnail)
    const { x, y, width, height } = parent.getBBox()
    if (!(width > 0 && height > 0)) throw Error('Board has empty bounds')

    const margin = 7
    const maxWidth = 360
    const maxHeight = 175
    const scale = Math.min((maxWidth - 2 * margin) / width, (maxHeight - 2 * margin) / height)
    const fittedWidth = Math.min(maxWidth, Math.ceil(width * scale + 2 * margin))
    const fittedHeight = Math.min(maxHeight, Math.ceil(height * scale + 2 * margin))
    const frameWidth = fittedWidth / scale
    const frameHeight = fittedHeight / scale
    const left = x - (frameWidth - width) / 2
    const top = y - (frameHeight - height) / 2
    thumbnail.setAttribute('viewBox', `${left} ${top} ${frameWidth} ${frameHeight}`)
    thumbnail.style.width = fittedWidth + 'px'
    thumbnail.style.height = fittedHeight + 'px'
    return { x: 0, y: 0, width: fittedWidth, height: fittedHeight }
  })
  return page.screenshot({ clip, omitBackground: true, animations: 'disabled' })
}

const server = await createServer({
  root,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null, ws: false },
})
try {
  await server.listen()
  const home = new URL('#home', server.resolvedUrls.local[0]).href
  const browser = await launchBrowser()
  try {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 860 },
      deviceScaleFactor: 2,
    })
    await page.goto(home)
    await page.locator(cards).first().waitFor()
    const names = await page.locator(cards).evaluateAll((elements) =>
      elements.map((element) => element.dataset.name),
    )
    const previews = []
    for (const name of names) previews.push([name, await capture(page, home, name)])
    await mkdir(output, { recursive: true })
    await Promise.all(previews.map(([name, png]) =>
      writeFile(new URL(encodeURIComponent(name) + '.png', output), png),
    ))
    console.log(`Generated ${previews.length} thumbnails.`)
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
