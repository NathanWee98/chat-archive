import type { Annotation, Message } from './types'

export type Annotations = ReadonlyMap<string, Annotation>

export interface Item {
  msg: Message
  iso: string // what is displayed: original, overlaid with any annotation
  local: boolean // true when the displayed value is a local annotation
}
export interface Row extends Item { first: boolean; last: boolean }
export interface Section { day: string; allMoved: boolean; rows: Row[] }

/** Overlays an annotation on the original time. The original is only ever read. */
export function displayIso(original: string, a?: Pick<Annotation, 'date' | 'time'>): string {
  const date = a?.date ?? original.slice(0, 10)
  const time = a?.time ? `${a.time}:00` : original.slice(11)
  return `${date}T${time}`
}

/** Drops halves that match the original; undefined means "nothing to annotate". */
export function normalise(original: string, date: string, time: string): { date?: string; time?: string } | undefined {
  const out: { date?: string; time?: string } = {}
  if (date && date !== original.slice(0, 10)) out.date = date
  if (time && time !== original.slice(11, 16)) out.time = time
  return out.date || out.time ? out : undefined
}

export const compareOriginal = (a: Message, b: Message) =>
  a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : a.id - b.id || (a.uid < b.uid ? -1 : 1)

export function buildTimeline(messages: Message[], annotations: Annotations): Item[] {
  const items = messages.map((msg): Item => {
    const a = msg.service ? undefined : annotations.get(msg.uid)
    return { msg, iso: a ? displayIso(msg.iso, a) : msg.iso, local: !!a }
  })
  return items.sort((a, b) => (a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : compareOriginal(a.msg, b.msg)))
}

/** Days whose every message was moved there by an annotation: the separator itself is then local. */
export function movedDays(items: Item[]): Set<string> {
  const real = new Set<string>()
  const all = new Set<string>()
  for (const { msg, iso } of items) {
    const day = iso.slice(0, 10)
    all.add(day)
    if (msg.iso.slice(0, 10) === day) real.add(day)
  }
  return new Set([...all].filter((d) => !real.has(d)))
}

const GROUP_MS = 10 * 60_000
const joined = (a: Item | undefined, b: Item | undefined) =>
  !!a && !!b && !a.msg.service && !b.msg.service && a.msg.fromId === b.msg.fromId &&
  a.iso.slice(0, 10) === b.iso.slice(0, 10) && Date.parse(`${b.iso}Z`) - Date.parse(`${a.iso}Z`) <= GROUP_MS

export function toSections(items: Item[], moved: Set<string>, start = 0, end = items.length): Section[] {
  const out: Section[] = []
  for (let i = Math.max(0, start); i < Math.min(end, items.length); i++) {
    const day = items[i].iso.slice(0, 10)
    if (out.at(-1)?.day !== day) out.push({ day, allMoved: moved.has(day), rows: [] })
    out.at(-1)!.rows.push({ ...items[i], first: !joined(items[i - 1], items[i]), last: !joined(items[i], items[i + 1]) })
  }
  return out
}
