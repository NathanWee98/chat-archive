export type Raw = Record<string, unknown>

/** One imported record. `raw` is the untouched export object and is never rewritten. */
export interface StoredMessage { chatId: string; uid: string; raw: Raw }

/** Local, user-made display override. Lives in its own store; either half may be absent. */
export interface Annotation {
  chatId: string
  uid: string
  date?: string // YYYY-MM-DD
  time?: string // HH:mm
  createdAt: string
  updatedAt: string
}

export interface SkippedRecord { index: number; reason: string; raw: unknown }

export interface ChatRecord {
  id: string
  name: string
  type: string
  header: Raw // original top-level export fields, minus messages
  meId: string | null
  importedAt: string
  sha256: string | null // of the original records
  messageCount: number
  skipped: SkippedRecord[]
  last: { text: string; iso: string } | null
}

export interface Entity { type: string; text: string; href?: string }

export interface Media {
  kind: 'photo' | 'video' | 'animation' | 'video_message' | 'sticker' | 'voice' | 'audio' | 'file'
  path: string | null // null when the export left the file out
  thumb: string | null
  name: string
  width?: number
  height?: number
  duration?: number
  size?: number
  emoji?: string
}

/** View model derived from `raw` at load time. */
export interface Message {
  uid: string
  id: number
  iso: string // original wall-clock time, exactly as exported
  service: string | null
  fromId: string
  fromName: string
  entities: Entity[]
  text: string
  media: Media | null
  extra: string | null
  replyTo: string | null
  forwardedFrom: string | null
  edited: boolean
  reactions: { emoji: string; count: number }[]
  raw: Raw
}

export interface ParsedChat {
  id: string
  name: string
  type: string
  header: Raw
  messages: StoredMessage[]
  skipped: SkippedRecord[]
  senders: { id: string; name: string; count: number }[]
  meId: string | null
  annotations: Annotation[]
  droppedAnnotations: number
  expectedSha256: string | null
}
