import { useMemo, useState } from 'react'
import { buildArchive } from '../lib/archive'
import { formatFull, formatShort } from '../lib/datetime'
import { attachMedia, clearAnnotations, deleteChat, explain, setMe, setSetting } from '../lib/db'
import { displayIso, type Annotations } from '../lib/timeline'
import { summary } from '../lib/telegram'
import type { ChatRecord, Message } from '../lib/types'
import { Action, Avatar, Confirm, Group, Icon, Notice, PickFile, Row, Sheet, toast } from './ui'

export function Info({ chat, messages, annotations, media, hasWallpaper, reload, onWallpaper, onEdit, onDeleted, onClose }: {
  chat: ChatRecord; messages: Message[]; annotations: Annotations; media: ReadonlySet<string>; hasWallpaper: boolean
  reload: () => Promise<void>; onWallpaper: (b: Blob | undefined) => void; onEdit: (uid: string) => void; onDeleted: () => void; onClose: () => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const senders = useMemo(() => [...new Map(messages.filter((m) => !m.service).map((m) => [m.fromId, m.fromName]))], [messages])
  const paths = useMemo(() => new Set(messages.flatMap((m) => (m.media?.path ? [m.media.path] : []))), [messages])
  const linked = [...paths].filter((p) => media.has(p)).length
  const edited = messages.filter((m) => annotations.has(m.uid))

  const run = (label: string, f: () => Promise<void>) => async () => {
    setBusy(label); setError('')
    try { await f() } catch (e) { setError(explain(e)) } finally { setBusy('') }
  }
  const prepare = run('export', async () => {
    const { file, intact } = await buildArchive(chat, messages, annotations)
    setFile(file)
    if (!intact) setError('The stored messages no longer match the checksum taken at import, so storage may be damaged. You can still export what’s here.')
  })
  // A separate tap, because iOS only opens the share sheet directly from a user gesture.
  const save = async () => {
    if (!file) return
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name })
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
  }
  return (
    <Sheet title="Chat info" onClose={onClose}>
      <div className="flex flex-col items-center pb-2 text-center">
        <Avatar id={chat.id} name={chat.name} size={88} />
        <p className="mt-2 text-[22px] font-semibold">{chat.name}</p>
      </div>
      {error && <Notice bad>{error}</Notice>}
      <Group>
        <Row label="Messages">{chat.messageCount.toLocaleString()}</Row>
        {messages.length > 0 && <Row label="Original dates">{formatShort(messages[0].iso)} – {formatShort(messages.at(-1)!.iso)}</Row>}
        {paths.size > 0 && <Row label="Media files">{linked} of {paths.size} added</Row>}
        {chat.skipped.length > 0 && <Row label="Unreadable records">{chat.skipped.length}</Row>}
      </Group>
      <Group note="Saves one JSON file with the original messages and your local times in separate sections. Media files aren’t included.">
        {file ? <Action onClick={save}><b>Save {file.name}</b></Action> : <Action disabled={!!busy} onClick={prepare}>{busy === 'export' ? 'Preparing…' : 'Export archive'}</Action>}
        {paths.size > 0 && <PickFile label={busy === 'media' ? 'Adding…' : 'Add media files'} multiple onFiles={(f) => run('media', async () => {
          const added = await attachMedia(chat.id, messages, f)
          await reload()
          toast(added.length ? `Added ${added.length} of ${f.length} files` : 'None of those files match a message in this chat')
        })()} />}
      </Group>
      {edited.length > 0 && (
        <Group title={`Local times (${edited.length})`}>
          {edited.slice(0, 200).map((m) => (
            <button key={m.uid} type="button" onClick={() => onEdit(m.uid)} className="block w-full px-4 py-2.5 text-left active:bg-white/5">
              <span className="block truncate text-[16px]">{summary(m)}</span>
              <span className="mt-0.5 flex items-center gap-1 text-[13px] text-local"><Icon n="pencil" size={12} w={2.4} />{formatFull(displayIso(m.iso, annotations.get(m.uid)))}</span>
              <span className="block text-[13px] text-sub">Original {formatFull(m.iso)}</span>
            </button>
          ))}
          <Confirm label="Reset all to original" confirm={`Reset ${edited.length}? Tap again`} onConfirm={run('reset', async () => { await clearAnnotations(chat.id); await reload(); toast('All times are back to the originals') })} />
        </Group>
      )}
      {senders.length > 0 && (
        <Group title="Shown on the right">
          <label className="flex min-h-[48px] items-center justify-between gap-3 px-4 text-[17px]">You are
            <select value={chat.meId ?? ''} onChange={(e) => run('me', async () => { await setMe(chat.id, e.target.value); await reload() })()} className="max-w-[60%] rounded-xl bg-white/10 px-3 py-1.5 text-[17px]">
              {!chat.meId && <option value="">Not set</option>}
              {senders.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        </Group>
      )}
      <Group title="Wallpaper">
        <PickFile label="Choose a photo" accept="image/*" onFiles={([f]) => run('wall', async () => { const b = new Blob([await f.arrayBuffer()], { type: f.type }); await setSetting('wallpaper', b); onWallpaper(b) })()} />
        {hasWallpaper && <Action onClick={run('wall', async () => { await setSetting('wallpaper', undefined); onWallpaper(undefined) })}>Use the default pattern</Action>}
      </Group>
      <Group note="Removes the messages, local times and media from this device. Telegram isn’t affected.">
        <Confirm label="Delete chat" confirm="Delete from this device? Tap again" onConfirm={run('delete', async () => { await deleteChat(chat.id); onDeleted() })} />
      </Group>
    </Sheet>
  )
}
