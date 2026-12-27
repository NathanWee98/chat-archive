// End-to-end checks against the production build, served from a sub-folder. Usage: npm run build && npm run e2e
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const server = createServer((q, r) => {
  const p = join('dist', new URL(q.url, 'http://x').pathname.replace(/^\/app\//, '').replace(/\/$/, '') || 'index.html')
  if (!q.url.startsWith('/app/') || !existsSync(p)) return r.writeHead(404).end()
  r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'text/plain' }).end(readFileSync(p))
})
await new Promise((r) => server.listen(0, r))
const URL_ = `http://localhost:${server.address().port}/app/`
mkdirSync('e2e/shots', { recursive: true })
const browser = await chromium.launch()
const problems = []

async function open(device = 'iPhone 15 Pro') {
  const ctx = await browser.newContext({ ...(typeof device === 'string' ? devices[device] : device), locale: 'en-GB', acceptDownloads: true })
  ctx.setDefaultTimeout(6000)
  const page = await ctx.newPage()
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('request', (r) => { if (!r.url().startsWith(URL_) && !/^(blob|data):/.test(r.url())) problems.push(`external request ${r.url()}`) })
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: typeof device === 'string' ? { top: 59, bottom: 34 } : {} }).catch((e) => console.log('safe area emulation unavailable:', e.message))
  await page.goto(URL_)
  return { ctx, page, shot: (n) => page.screenshot({ path: `e2e/shots/${n}.png` }) }
}
const json = (page, name, data) => page.locator('input[type=file]').first().setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)) })
const stored = (page, store) => page.evaluate((s) => new Promise((ok, no) => { const o = indexedDB.open('chat-archive'); o.onsuccess = () => { const q = o.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { o.result.close(); ok(q.result) }; q.onerror = no } }), store)
const days = (page) => page.locator('main [data-day]').evaluateAll((e) => e.map((x) => x.dataset.day))
const settle = (page) => page.waitForTimeout(450)

async function core() {
  const { ctx, page, shot } = await open()
  await shot('1-empty')
  await json(page, 'messages.html', '<html>')
  await page.getByRole('alert').filter({ hasText: 'HTML export' }).waitFor()
  await page.getByRole('button', { name: 'Try a sample chat' }).click()
  await settle(page); await shot('2-import')
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.locator('[data-uid="15"]').waitFor()
  await page.waitForTimeout(3600); await shot('3-chat')
  const originals = JSON.stringify(await stored(page, 'messages'))
  assert.deepEqual(await days(page), ['2024-03-14', '2024-03-15', '2024-03-17'])

  // cancel leaves no trace
  await page.locator('[data-uid="13"] .bubble').click()
  await page.locator('input[type=date]').fill('2024-04-02')
  await page.getByRole('button', { name: 'Cancel' }).click()
  assert.equal((await stored(page, 'annotations')).length, 0)

  // edit: preview updates before saving; the separator, order and label update after
  await page.locator('[data-uid="13"] .bubble').click()
  await page.locator('input[type=date]').fill('2024-04-02')
  await page.locator('input[type=time]').fill('08:30')
  await page.getByRole('group', { name: 'Preview' }).locator('[data-day="2024-04-02"]').getByText('local date').waitFor()
  await settle(page); await shot('4-editor')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  assert.deepEqual(await days(page), ['2024-03-14', '2024-03-15', '2024-03-17', '2024-04-02'])
  assert.match(await page.locator('[data-uid="13"]').innerText(), /local\s*08:30/)
  await page.waitForTimeout(1700); await shot('5-edited')
  assert.equal(JSON.stringify(await stored(page, 'messages')), originals, 'originals must be untouched')

  // offline, with the server gone, in a new tab
  await page.evaluate(() => navigator.serviceWorker.ready)
  await ctx.setOffline(true)
  await page.close()
  const p2 = await ctx.newPage()
  await p2.goto(URL_)
  await p2.getByRole('button', { name: /Maya/ }).click()
  await p2.locator('[data-uid="13"]').getByText('local').last().waitFor()
  assert.ok(await p2.evaluate(async () => (await fetch('./wallpaper.svg')).ok), 'wallpaper is cached')
  const css = await p2.evaluate(() => getComputedStyle(document.querySelector('.wall'), '::before').maskImage)
  assert.ok(css.includes('/app/wallpaper.svg'), css)

  // search
  await p2.getByRole('button', { name: 'Search' }).click()
  await p2.getByPlaceholder('Search this chat').fill('late')
  await p2.getByText('1 of 2').waitFor(); await settle(p2); await p2.screenshot({ path: 'e2e/shots/6-search.png' })
  await p2.getByRole('button', { name: 'Close search' }).click()

  // export
  await p2.getByRole('button', { name: 'Chat info' }).click()
  await settle(p2); await p2.screenshot({ path: 'e2e/shots/7-info.png' })
  const box = await p2.locator('.sheet').boundingBox()
  assert.ok(Math.abs(box.y + box.height - p2.viewportSize().height) <= 1 && box.y >= 0, `sheet misplaced ${JSON.stringify(box)}`)
  await p2.getByRole('button', { name: 'Export archive' }).click()
  await p2.evaluate(() => { navigator.canShare = undefined })
  const [dl] = await Promise.all([p2.waitForEvent('download'), p2.getByRole('button', { name: /^Save .*json/ }).click()])
  const text = readFileSync(await dl.path(), 'utf8'), archive = JSON.parse(text)
  assert.equal(archive.originalExport.messages.find((m) => m.id === 13).date, '2024-03-17T10:15:00')
  assert.equal(archive.localAnnotations[0].displayDate, '2024-04-02')

  // media linking
  await p2.locator('dialog input[type=file][multiple]').setInputFiles({ name: 'photo_1@15-03-2024_07-21-05.jpg', mimeType: 'image/png', buffer: readFileSync('public/icon-512.png') })
  await p2.getByText('1 of 2 added').waitFor()

  // delete, then restore from the archive
  await p2.getByRole('button', { name: 'Delete chat' }).click()
  await p2.getByRole('button', { name: /Tap again/ }).click()
  await p2.getByText('No chats yet').waitFor()
  for (const s of ['messages', 'annotations', 'media']) assert.equal((await stored(p2, s)).length, 0)
  await json(p2, dl.suggestedFilename(), text)
  await p2.getByText('Unchanged since export').waitFor()
  await p2.getByRole('button', { name: 'Import', exact: true }).click()
  await p2.locator('[data-uid="13"]').getByText('local').last().waitFor()
  assert.equal(JSON.stringify(await stored(p2, 'messages')), originals)

  // reset to original
  await p2.locator('[data-uid="13"] .bubble').click()
  await p2.getByRole('button', { name: 'Remove and use original time' }).click()
  await p2.locator('dialog').waitFor({ state: 'detached' })
  assert.deepEqual(await days(p2), ['2024-03-14', '2024-03-15', '2024-03-17'])
  assert.equal((await stored(p2, 'annotations')).length, 0)

  // tampered archive is called out
  archive.originalExport.messages[0].date = '2020-01-01T00:00:00'
  await p2.getByRole('button', { name: 'Back to chats' }).click()
  await json(p2, 'x.json', archive)
  await p2.getByText('Changed since export').waitFor()
  await ctx.close()
  return 'core'
}

async function large() {
  const { ctx, page, shot } = await open('iPhone SE (3rd gen)')
  const N = 20000, t0 = Date.UTC(2022, 0, 1), names = ['Ana', 'Ben Ode', 'Chidi', 'Me']
  const messages = Array.from({ length: N }, (_, i) => {
    const who = Math.floor(i / 3) % 4
    return { id: i + 1, type: 'message', date: new Date(t0 + i * 9e5).toISOString().slice(0, 19), from: names[who], from_id: `user${who}`, text: `Message ${i + 1} ${'lorem ipsum '.repeat(i % 9)}` }
  })
  messages.push({ id: N + 1, type: 'service', date: '2022-08-01T00:00:00', actor: 'Ana', actor_id: 'user0', action: 'pin_message', text: '' })
  await json(page, 'result.json', { name: 'Trail group', type: 'private_group', id: 77, messages })
  assert.ok(await page.getByRole('button', { name: 'Import', exact: true }).isDisabled(), 'must choose a side first')
  await page.locator('dialog button', { hasText: 'Me' }).click()
  const t = Date.now()
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.locator(`[data-uid="${N + 1}"]`).waitFor()
  console.log(`  imported and opened ${N} messages in ${Date.now() - t} ms`)
  assert.ok((await page.locator('[data-uid]').count()) < 400, 'list is windowed')
  const sc = page.getByTestId('scroller')

  // paging up must not move what is on screen
  const probe = () => sc.evaluate((el) => { const n = [...el.querySelectorAll('[data-uid]')].find((x) => x.getBoundingClientRect().top > 200); return [n.dataset.uid, Math.round(n.getBoundingClientRect().top)] })
  const topOf = (u) => page.locator(`[data-uid="${u}"]`).evaluate((n) => Math.round(n.getBoundingClientRect().top))
  await sc.evaluate((el) => { el.scrollTop = -(el.scrollHeight - el.clientHeight - 1500) })
  await settle(page)
  const before = await page.locator('[data-uid]').count(), [u, y] = await probe()
  await sc.evaluate((el) => { el.scrollTop = -(el.scrollHeight - el.clientHeight - 1300) })
  const y1 = await topOf(u); await settle(page)
  assert.ok((await page.locator('[data-uid]').count()) > before, 'older page loaded')
  assert.ok(Math.abs((await topOf(u)) - y1) <= 1, `view moved ${y}→${y1}→${await topOf(u)}`)

  await page.getByRole('button', { name: 'Search' }).click()
  await page.getByPlaceholder('Search this chat').fill('message 5000 ')
  await page.locator('[data-uid="5000"]').waitFor(); await settle(page); await shot('8-group-se')
  await page.getByRole('button', { name: 'Close search' }).click()
  // paging down (rows appended below) must not move the view either
  await sc.evaluate((el) => { el.scrollTop = -1500 }); await settle(page)
  const [d] = await probe(); const n1 = await page.locator('[data-uid]').count()
  const r = await sc.evaluate(async (el, id) => { el.scrollTop = -1300; const a = el.querySelector(`[data-uid="${id}"]`).getBoundingClientRect().top; await new Promise((k) => setTimeout(k, 400)); return [a, el.querySelector(`[data-uid="${id}"]`).getBoundingClientRect().top] }, d)
  assert.ok((await page.locator('[data-uid]').count()) > n1, 'newer page loaded')
  assert.ok(Math.abs(r[0] - r[1]) <= 1, `view moved on append ${r}`)
  const strays = await sc.evaluate((el) => {
    const out = [...el.querySelectorAll('.bubble.out')].map((e) => [e.getBoundingClientRect(), e.style.getPropertyValue('--bot')]).filter(([r]) => r.bottom > 0 && r.top < innerHeight)
    const red = out.map(([, c]) => +c.match(/\d+/)[0])
    return { n: out.length, falling: red.every((v, i) => !i || v <= red[i - 1]), red }
  })
  assert.ok(strays.n > 1 && strays.falling && strays.red[0] > strays.red.at(-1), `bubble colours follow the screen ${JSON.stringify(strays)}`)
  await page.getByRole('button', { name: 'Go to latest' }).click()
  await page.locator(`[data-uid="${N + 1}"]`).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await ctx.close()
  return 'large'
}

// The reference phone: 461×678 pt with a control rail on the right.
async function rail() {
  const { ctx, page, shot } = await open({ viewport: { width: 461, height: 678 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
  const m = (id, me, date, text, x) => ({ id, type: 'message', date, from: me ? 'Me' : 'Sam', from_id: me ? 'user1' : 'user5', text, ...x })
  await json(page, 'result.json', { name: 'Sam (Test)', type: 'personal_chat', id: 5, messages: [
    m(1, 0, '2026-02-10T17:04:00', 'Are you around for the long planning lunch on Friday, near the station?'), m(2, 0, '2026-02-10T17:04:10', 'Table for six'),
    m(3, 1, '2026-02-10T17:20:00', 'Yes! Booking it for noon, will send you the address'), m(4, 1, '2026-02-10T17:21:00', 'sounds good'),
    m(5, 0, '2026-02-11T09:00:00', ['Menu is at ', { type: 'link', text: 'https://example.com/menu' }]), m(6, 1, '2026-02-11T09:10:00', 'thanks!', { reply_to_message_id: 5 }),
    m(7, 0, '2026-02-11T09:11:00', 'np, see you', { reply_to_message_id: 6 }), m(8, 1, '2026-09-09T11:49:00', 'running late haha', { edited: '2026-09-09T11:50:00' }),
    m(9, 0, '2026-09-09T11:52:00', 'No rush'), m(10, 1, '2026-09-09T11:53:00', 'there in five!'),
  ] })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.locator('[data-uid="10"]').waitFor(); await page.waitForTimeout(3600); await shot('9-rail-chat')
  const b = (s) => page.locator(s).evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.height].map((n) => Math.round(n * 10) / 10) })
  console.log('  bubble in', await b('[data-uid="9"] .bubble'), 'out', await b('[data-uid="10"] .bubble'), 'two-line', await b('[data-uid="1"] .bubble'))
  const tone = (u) => page.locator(`[data-uid="${u}"] .bubble`).evaluate((e) => getComputedStyle(e).getPropertyValue('--bot'))
  assert.notEqual(await tone(3), await tone(10), 'colour follows screen position')
  console.log('  tones top→bottom', await tone(3), await tone(8), await tone(10))
  await page.getByRole('button', { name: 'Back to chats' }).click(); await settle(page); await shot('10-rail-list')
  await ctx.close()
  return 'rail'
}

const res = await Promise.allSettled([core(), large(), rail()])
for (const r of res) console.log(r.status === 'fulfilled' ? `ok   ${r.value}` : `FAIL ${r.reason?.stack ?? r.reason}`)
if (problems.length) console.log('problems:', [...new Set(problems)])
await browser.close(); server.close()
process.exit(problems.length || res.some((r) => r.status === 'rejected') ? 1 : 0)
