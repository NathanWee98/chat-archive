import { isDate, isIso, isTime } from './datetime'
import type { Annotation, Entity, Media, Message, ParsedChat, Raw, SkippedRecord, StoredMessage } from './types'

export class ImportError extends Error {}

export const ARCHIVE_FORMAT = 'offline-chat-archive'

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

export function parseFile(text: string): ParsedChat[] {
  const head = text.slice(0, 200).trimStart().toLowerCase()
  if (!head) throw new ImportError('This file is empty.')
  if (head.startsWith('<'))
    throw new ImportError('This is an HTML export. In Telegram Desktop choose “Machine-readable JSON” when exporting.')
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new ImportError('This file isn’t valid JSON. It may be incomplete — try exporting it again.')
  }
  if (!isObj(data)) throw new ImportError('This JSON file isn’t a Telegram export.')

  if (data.format === ARCHIVE_FORMAT) {
    if (data.version !== 1) throw new ImportError('This archive was made by a newer version of the app.')
    if (!isObj(data.originalExport)) throw new ImportError('This archive is missing its original messages.')
    return [parseArchive(data, data.originalExport)]
  }
  if (Array.isArray(data.messages)) return [parseChat(data, null)]

  if (isObj(data.chats) || isObj(data.left_chats)) {
    const info = isObj(data.personal_information) ? data.personal_information : {}
    const self = num(info.user_id) !== undefined ? `user${info.user_id}` : null
    const lists = [data.chats, data.left_chats].flatMap((c) => (isObj(c) && Array.isArray(c.list) ? c.list : []))
    const chats = lists.filter((c): c is Raw => isObj(c) && Array.isArray(c.messages)).map((c) => parseChat(c, self))
    const filled = chats.filter((c) => c.messages.length > 0)
    if (!filled.length) throw new ImportError('This account export doesn’t contain any messages.')
    return filled
  }
  throw new ImportError('No messages found. Choose the result.json file from a Telegram Desktop export.')
}

function parseArchive(data: Raw, original: Raw): ParsedChat {
  const chat = parseChat(original, str(data.selfId) ?? null)
  if (Array.isArray(data.unreadableRecords)) chat.skipped.push(...(data.unreadableRecords.filter(isObj) as unknown as SkippedRecord[]))
  chat.expectedSha256 = str(data.originalSha256) ?? null
  const known = new Set(chat.messages.map((m) => m.uid))
  const list = Array.isArray(data.localAnnotations) ? data.localAnnotations : []
  const now = new Date().toISOString()
  for (const a of list) {
    const uid = isObj(a) ? str(a.messageUid) : undefined
    const date = isObj(a) && isDate(a.displayDate) ? a.displayDate : undefined
    const time = isObj(a) && isTime(a.displayTime) ? a.displayTime : undefined
    if (!isObj(a) || !uid || !known.has(uid) || (!date && !time)) { chat.droppedAnnotations++; continue }
    const ann: Annotation = { chatId: chat.id, uid, createdAt: str(a.createdAt) ?? now, updatedAt: str(a.updatedAt) ?? now }
    if (date) ann.date = date
    if (time) ann.time = time
    chat.annotations.push(ann)
  }
  return chat
}

function parseChat(source: Raw, self: string | null): ParsedChat {
  const { messages: list, ...header } = source
  const type = str(header.type) ?? 'unknown'
  const name = str(header.name) ?? (type === 'saved_messages' ? 'Saved Messages' : 'Deleted Account')
  const id = `tg${header.id ?? `-${name}`}`
  const messages: StoredMessage[] = []
  const skipped: SkippedRecord[] = []
  const seen = new Map<number, number>()
  const senders = new Map<string, { id: string; name: string; count: number }>()

  if (!Array.isArray(list)) throw new ImportError('This archive is missing its original messages.')
  list.forEach((raw: unknown, index) => {
    const skip = (reason: string) => { skipped.push({ index, reason, raw }) }
    if (!isObj(raw)) return skip('not a message object')
    const mid = num(raw.id)
    if (mid === undefined) return skip('missing message id')
    if (!isIso(raw.date)) return skip('missing or invalid date')
    const n = (seen.get(mid) ?? 0) + 1
    seen.set(mid, n)
    messages.push({ chatId: id, uid: n === 1 ? String(mid) : `${mid}#${n}`, raw })
    if (raw.type !== 'service') {
      const fid = senderId(raw)
      const s = senders.get(fid)
      if (s) s.count++
      else senders.set(fid, { id: fid, name: str(raw.from) ?? 'Deleted Account', count: 1 })
    }
  })

  const people = [...senders.values()].sort((a, b) => b.count - a.count)
  let meId = self
  if (!meId && type === 'personal_chat' && header.id !== undefined) {
    // In a private chat the export's id is the other person, so the remaining sender is you.
    const others = people.filter((p) => p.id !== `user${header.id}`)
    if (others.length === 1) meId = others[0].id
  }
  if (!meId && type === 'saved_messages') meId = people[0]?.id ?? null
  return { id, name, type, header, messages, skipped, senders: people, meId, annotations: [], droppedAnnotations: 0, expectedSha256: null }
}

const senderId = (raw: Raw) => str(raw.from_id) ?? `name:${str(raw.from) ?? ''}`

const missing = (p: string | undefined) => !p || p.startsWith('(File ')

function toEntities(text: unknown): Entity[] {
  if (typeof text === 'string') return text ? [{ type: 'plain', text }] : []
  if (!Array.isArray(text)) return []
  return text.flatMap((p): Entity[] => {
    if (typeof p === 'string') return p ? [{ type: 'plain', text: p }] : []
    if (!isObj(p) || typeof p.text !== 'string') return []
    return [{ type: str(p.type) ?? 'plain', text: p.text, href: str(p.href) }]
  })
}

function toMedia(raw: Raw): Media | null {
  const dims = { width: num(raw.width), height: num(raw.height), duration: num(raw.duration_seconds) }
  const photo = str(raw.photo)
  if (photo) return { kind: 'photo', path: missing(photo) ? null : photo, thumb: null, name: 'Photo', ...dims, size: num(raw.photo_file_size) }
  const file = str(raw.file)
  if (!file) return null
  const kinds: Record<string, Media['kind']> = {
    sticker: 'sticker', video_message: 'video_message', voice_message: 'voice', animation: 'animation', video_file: 'video', audio_file: 'audio',
  }
  const thumb = str(raw.thumbnail)
  const path = missing(file) ? null : file
  const title = [str(raw.performer), str(raw.title)].filter(Boolean).join(' – ')
  return {
    kind: kinds[str(raw.media_type) ?? ''] ?? 'file', path, thumb: missing(thumb) ? null : thumb!,
    name: title || str(raw.file_name) || path?.split('/').pop() || 'File',
    ...dims, size: num(raw.file_size), emoji: str(raw.sticker_emoji),
  }
}

function toExtra(raw: Raw): string | null {
  if (isObj(raw.poll)) {
    const answers = Array.isArray(raw.poll.answers) ? raw.poll.answers.filter(isObj) : []
    return [`📊 ${str(raw.poll.question) ?? 'Poll'}`, ...answers.map((a) => `• ${str(a.text) ?? ''} — ${num(a.voters) ?? 0}`)].join('\n')
  }
  if (isObj(raw.location_information))
    return `📍 ${str(raw.place_name) ?? 'Location'}\n${raw.location_information.latitude}, ${raw.location_information.longitude}`
  if (isObj(raw.contact_information)) {
    const c = raw.contact_information
    return `👤 ${[str(c.first_name), str(c.last_name)].filter(Boolean).join(' ')}\n${str(c.phone_number) ?? ''}`
  }
  return null
}

function serviceText(raw: Raw): string {
  const who = str(raw.actor) ?? 'Someone'
  const members = Array.isArray(raw.members) ? raw.members.filter((m) => typeof m === 'string').join(', ') : ''
  const title = str(raw.title) ?? ''
  const dur = num(raw.duration_seconds)
  switch (raw.action) {
    case 'phone_call':
      return dur ? `${who} called · ${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}` : `${who} called · ${str(raw.discard_reason) ?? 'no answer'}`
    case 'pin_message': return `${who} pinned a message`
    case 'create_group': return `${who} created the group “${title}”`
    case 'create_channel': return `${who} created the channel “${title}”`
    case 'invite_members': return `${who} added ${members}`
    case 'remove_members': return `${who} removed ${members}`
    case 'join_group_by_link': return `${who} joined via invite link`
    case 'edit_group_title': return `${who} changed the name to “${title}”`
    case 'edit_group_photo': return `${who} updated the photo`
    case 'clear_history': return 'History was cleared'
    default: return `${who} · ${String(raw.action ?? 'service message').replace(/_/g, ' ')}`
  }
}

export function toMessage({ uid, raw }: StoredMessage): Message {
  const entities = toEntities(raw.text)
  const service = raw.type === 'service'
  const reactions = Array.isArray(raw.reactions) ? raw.reactions.filter(isObj) : []
  return {
    uid, raw,
    id: raw.id as number,
    iso: raw.date as string,
    service: service ? serviceText(raw) : null,
    fromId: senderId(raw),
    fromName: str(raw.from) ?? 'Deleted Account',
    entities,
    text: entities.map((e) => e.text).join(''),
    media: service ? null : toMedia(raw),
    extra: toExtra(raw),
    replyTo: num(raw.reply_to_message_id) !== undefined ? String(raw.reply_to_message_id) : null,
    forwardedFrom: str(raw.forwarded_from) ?? null,
    edited: !!raw.edited,
    reactions: reactions.map((r) => ({ emoji: str(r.emoji) ?? '⭐', count: num(r.count) ?? 1 })),
  }
}

const LABEL: Record<Media['kind'], string> = {
  photo: '🖼 Photo', video: '📹 Video', animation: 'GIF', video_message: '📹 Video message', sticker: 'Sticker', voice: '🎤 Voice message', audio: '🎵 Audio', file: '📎 File',
}
export function summary(m: Message): string {
  if (m.service) return m.service
  if (m.media?.kind === 'sticker') return `${m.media.emoji ?? ''} Sticker`.trim()
  const label = m.media ? LABEL[m.media.kind] : ''
  return m.text ? (m.media ? `${label.split(' ')[0]} ${m.text}` : m.text) : label || m.extra || 'Message'
}
