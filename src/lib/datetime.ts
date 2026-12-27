// Telegram exports naive wall-clock strings. They are handled as text (or as fake-UTC for
// formatting only) so a device time zone or DST change can never shift them.
const ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/

export const isDate = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}
export const isTime = (s: unknown): s is string => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
export const isIso = (s: unknown): s is string =>
  typeof s === 'string' && ISO.test(s) && isDate(s.slice(0, 10)) && isTime(s.slice(11, 16)) && Number(s.slice(17)) < 60

const utc = (iso: string) => new Date(`${iso}Z`)
// Telegram's English wording (December 13, 3:47 AM) with the device's own 12/24-hour choice.
const hour12 = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 ?? false
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...o, timeZone: 'UTC', ...(o.hour && { hourCycle: hour12 ? 'h12' : 'h23' }) })
// 24-hour locales pad the hour (08:30); 12-hour ones don't (8:30 AM).
const hour = hour12 ? 'numeric' : '2-digit'
const time = fmt({ hour, minute: '2-digit' })
const dayMonth = fmt({ day: 'numeric', month: 'long' })
const dayMonthYear = fmt({ day: 'numeric', month: 'long', year: 'numeric' })
const short = fmt({ day: 'numeric', month: 'short', year: 'numeric' })
const full = fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour, minute: '2-digit', second: '2-digit' })

export const formatTime = (iso: string) => time.format(utc(iso)).replace('\u202f', ' ')
export const formatDay = (day: string, thisYear = new Date().getFullYear()) =>
  (Number(day.slice(0, 4)) === thisYear ? dayMonth : dayMonthYear).format(utc(`${day}T00:00:00`))
export const formatShort = (iso: string) => short.format(utc(iso))
export const formatFull = (iso: string) => full.format(utc(iso))
/** Chat-list stamp: time today, weekday this week, then 13/12, then 10/11/25. */
export function formatListDate(iso: string, now = new Date()): string {
  const [y, m, d] = iso.slice(0, 10).split('-')
  const age = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)) / 864e5)
  if (age === 0) return formatTime(iso)
  if (age > 0 && age < 7) return fmt({ weekday: 'short' }).format(utc(iso))
  return Number(y) === now.getFullYear() ? `${d}/${m}` : `${d}/${m}/${y.slice(2)}`
}
export const formatDuration = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
