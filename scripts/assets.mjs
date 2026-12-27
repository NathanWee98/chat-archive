// Generates the original doodle wallpaper and app icons. Run: node scripts/assets.mjs (needs Playwright for the PNGs)
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const D = [ // 24×24 line doodles
  'M12 20C5 15 3 11 4 8c1-4 6-4 8 0 2-4 7-4 8 0 1 3-1 7-8 12Z',
  'M12 3l2.6 5.8 6.2.6-4.700 4.200 1.400 6.200L12 16.600 6.500 19.800l1.400-6.200L3.200 9.400l6.200-.6Z',
  'M5 9h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5ZM16 11h2a2 2 0 0 1 0 5h-2M8 3v3M12 3v3',
  'M7 18a4 4 0 0 1 0-8 5 5 0 0 1 10-1 4.500 4.500 0 0 1 0 9Z',
  'M19 14A8 8 0 1 1 10 5a6.500 6.500 0 0 0 9 9Z',
  'M5 19C4 10 10 4 20 4c0 10-6 16-15 15ZM5 19 14 10',
  'M9 18V6l10-2v12M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0ZM19 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0Z',
  'M3 8h4l2-3h6l2 3h4v11H3ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  'M9 17c0-3-3-4-3-8a6 6 0 0 1 12 0c0 4-3 5-3 8ZM10 21h4',
  'M4 10h16v10H4ZM3 6h18v4H3ZM12 6v14M12 6C9 1 5 3 8 6M12 6c3-5 7-3 4 0',
  'M3 12a9 9 0 0 1 18 0ZM12 12v7a2 2 0 0 1-4 0M12 3V1',
  'M3 12c4-6 11-6 15 0-4 6-11 6-15 0ZM18 12l4-4v8ZM8 11v.1',
  'M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM6.500 14.500C1 18 1 20 6 18.500s14-7 16-10.500-1-3-5 0',
  'M12 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM11 11l9 9M17 17l2-2M14 14l2-2',
  'M7 11 12 22l5-11M6 11a6 6 0 1 1 12 0Z',
  'M12 16c-4 0-6-4-6-7a6 6 0 0 1 12 0c0 3-2 7-6 7ZM12 16c-2 3 2 4 0 7',
  'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 10v.1M16 10v.1M8 14c2 3 6 3 8 0',
  'M6 5 5 11a7 7 0 1 0 14 0L18 5l-4 2h-4ZM9 12v.1M15 12v.1M12 14v1M3 14h3M18 14h3',
  'M4 12a8 8 0 0 1 16 0ZM10 12v6a2 2 0 0 0 4 0v-6M9 8v.1M14 7v.1',
  'M12 21v-9M12 12c-4 1-7-1-7-5 4 0 7 1 7 5ZM12 14c0-4 3-6 7-6 0 4-3 6-7 6Z',
  'M4 5l17 5-12 11ZM10 11v.1M13 13v.1M10 15v.1',
  'M3 20 9 9l4 6 2-3 6 8ZM18 6v.1',
  'M4 13c0-3 3-4 5-3 0-5 7-6 8-1l3 1-3 1.500c1 5-3 7.500-7 7.500-4 0-6-2-6-6ZM14 8v.1M8 14c2 2 4 1 5-1',
  'M3 15h18l-3 5H6ZM12 15V3l6 9h-6M12 6l-5 6h5',
  'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM6 9l1 1M16 6l-1 1M18 15l-1-1M9 18v-1',
  'M5 20V10a7 7 0 0 1 14 0v10l-2.400-2-2.300 2-2.300-2-2.300 2-2.300-2ZM9.500 10v.5M14.500 10v.5M11 14h2',
  'M3 19h14c4 0 5-3 4-6M17 13a5 5 0 1 0-5 5M14 13a2 2 0 1 0-2 2M21 13V9M21 13l-2-3M3 19c1-2 3-2 5-2',
  'M8 21h8l1.500-9h-11ZM6.500 12a5.500 5.500 0 0 1 11 0M12 6.500V4M12 4a1 1 0 1 0-.1 0',
  'M4 7h16v11H4ZM4 7l8 6 8-6',
  'M12 3v15M8 6a4 4 0 0 1 8 0M5 13c0 5 3 7 7 7s7-2 7-7M5 13l-2 2M19 13l2 2M9 9h6',
]
let seed = 11
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
// Dart-throwing on a torus: big doodles first, then smaller ones, then dots and swirls in the gaps.
const W = 462, H = 860, placed = []
const fits = (x, y, r) => placed.every(([a, b, q]) => {
  const dx = Math.min(Math.abs(x - a), W - Math.abs(x - a)), dy = Math.min(Math.abs(y - b), H - Math.abs(y - b))
  return Math.hypot(dx, dy) > r + q
})
let out = ''
const stamp = (x, y, r, t, d) => {
  for (const dx of [0, W, -W]) for (const dy of [0, H, -H]) {
    const X = x + dx, Y = y + dy
    if (X > -r && X < W + r && Y > -r && Y < H + r) out += `<path transform="translate(${X.toFixed(1)} ${Y.toFixed(1)}) ${t}" d="${d}"/>`
  }
}
let last = []
const fill = (size, tries, pad) => { for (let i = 0; i < tries; i++) {
  const x = rnd() * W, y = rnd() * H, s = size * (0.9 + rnd() * 0.2), r = s * 0.5
  if (!fits(x, y, r + pad)) continue
  let k; do k = Math.floor(rnd() * D.length); while (last.includes(k)); last = [...last.slice(-14), k]
  placed.push([x, y, r])
  stamp(x, y, s, `rotate(${Math.round(rnd() * 50 - 25)}) scale(${(s / 24).toFixed(2)}) translate(-12 -12)`, D[k])
} }
fill(62, 700, 2); fill(44, 2500, 0); fill(30, 4000, -1)
const SMALL = ['M2 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z', 'M0 0c1-2 4 0 3 2-1 3-6 2-6-1 0-4 5-6 8-3', 'M0-5l1.500 3.300 3.600.4-2.700 2.400.8 3.600L0 3-3.200 4.700l.8-3.600-2.700-2.400 3.600-.4Z']
for (let i = 0; i < 5000; i++) {
  const k = i % 5 < 3 ? 0 : i % 5 - 2, x = rnd() * W, y = rnd() * H, r = k ? 6 : 2.500
  if (fits(x, y, r)) { placed.push([x, y, r + (k ? 2 : 8)]); stamp(x, y, 8, '', SMALL[k]) }
}
writeFileSync('public/wallpaper.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><style>path{vector-effect:non-scaling-stroke}</style><g fill="none" stroke="#fff" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">${out}</g></svg>`)

const { chromium } = createRequire(import.meta.url)('playwright')
const b = await chromium.launch(), p = await b.newPage()
for (const [n, s] of [['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512]]) {
  await p.setViewportSize({ width: s, height: s })
  await p.setContent(`<body style="margin:0"><svg width="${s}" height="${s}" viewBox="0 0 100 100" style="display:block"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#5a8cff"/><stop offset="1" stop-color="#3551d8"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><path d="M28 27h44a9 9 0 0 1 9 9v22a9 9 0 0 1-9 9H46L32 78v-11h-4a9 9 0 0 1-9-9V36a9 9 0 0 1 9-9Z" fill="#fff"/><path d="M50 36v11.500l8 5" fill="none" stroke="#3f63e4" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`)
  await p.screenshot({ path: `public/${n}.png` })
}
await b.close()
