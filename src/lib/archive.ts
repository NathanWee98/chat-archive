import { hashRecords } from './db'
import { ARCHIVE_FORMAT } from './telegram'
import { compareOriginal, displayIso, type Annotations } from './timeline'
import type { ChatRecord, Message } from './types'

export async function buildArchive(chat: ChatRecord, messages: Message[], annotations: Annotations) {
  const sorted = [...messages].sort(compareOriginal)
  const byUid = new Map(sorted.map((m) => [m.uid, m]))
  const hash = await hashRecords(sorted)
  const archive = {
    format: ARCHIVE_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    notice:
      'originalExport holds the imported Telegram records, unmodified. localAnnotations are display dates/times added by the user on their own device; they are not Telegram metadata.',
    selfId: chat.meId,
    originalSha256: hash,
    originalExport: { ...chat.header, messages: sorted.map((m) => m.raw) },
    localAnnotations: [...annotations.values()].filter((a) => byUid.has(a.uid)).map((a) => {
      const original = byUid.get(a.uid)!.iso
      return {
        messageUid: a.uid, originalDateTime: original, displayDate: a.date ?? null, displayTime: a.time ?? null,
        resultingDisplayDateTime: displayIso(original, a), createdAt: a.createdAt, updatedAt: a.updatedAt,
      }
    }),
    unreadableRecords: chat.skipped,
  }
  const slug = chat.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'chat'
  return {
    intact: !hash || !chat.sha256 || hash === chat.sha256,
    file: new File([JSON.stringify(archive, null, 1)], `${slug}-archive-${archive.exportedAt.slice(0, 10)}.json`, { type: 'application/json' }),
  }
}
