// Bubble colour follows position on screen. Stops are sampled from the reference screenshots: [fraction from top, r, g, b].
type Stop = [number, number, number, number]
const OUT: Stop[] = [[0.11, 148, 77, 192], [0.38, 134, 76, 223], [0.525, 129, 77, 240], [0.6, 117, 82, 247], [0.75, 91, 93, 255], [0.87, 69, 101, 246], [1, 66, 100, 246]]
const IN: Stop[] = [[0, 54, 42, 42], [0.45, 53, 36, 48], [1, 49, 34, 52]]

export function colourAt(stops: Stop[], at: number): string {
  const i = stops.findIndex((s) => s[0] >= at)
  if (i === 0 || i === -1) return `rgb(${stops.at(i)!.slice(1).join(' ')})`
  const [a, b] = [stops[i - 1], stops[i]]
  const t = (at - a[0]) / (b[0] - a[0])
  return `rgb(${[1, 2, 3].map((k) => Math.round(a[k] + (b[k] - a[k]) * t)).join(' ')})`
}

/** Colours the bubbles visible in `view`. All reads happen before any write, so this never forces extra layout. */
export function tint(view: HTMLElement | null) {
  if (!view) return
  const v = view.getBoundingClientRect()
  const seen: [HTMLElement, DOMRect][] = []
  for (const el of view.querySelectorAll<HTMLElement>('.bubble.in, .bubble.out')) {
    const r = el.getBoundingClientRect()
    if (r.bottom < v.top - 200) continue
    if (r.top > v.bottom + 200) break
    seen.push([el, r])
  }
  for (const [el, r] of seen) {
    const stops = el.classList.contains('out') ? OUT : IN
    el.style.setProperty('--top', colourAt(stops, (r.top - v.top) / v.height))
    el.style.setProperty('--bot', colourAt(stops, (r.bottom - v.top) / v.height))
  }
}
