import { useEffect, useState } from 'react'
import { explain, hashRecords, importChat } from '../lib/db'
import { toMessage } from '../lib/telegram'
import type { ParsedChat } from '../lib/types'
import { Avatar, Group, Icon, Notice, Row, Sheet, TextButton, toast } from './ui'

const n = (x: number, one: string) => `${x.toLocaleString()} ${one}${x === 1 ? '' : 's'}`

export function ImportSheet({ chats, onDone, onClose }: { chats: ParsedChat[]; onDone: (openId?: string) => void; onClose: () => void }) {
  const [picked, setPicked] = useState(() => new Set(chats.length === 1 ? [chats[0].id] : []))
  const [me, setMe] = useState(chats[0].meId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [verified, setVerified] = useState<boolean | null>(null)
  const one = chats.length === 1 ? chats[0] : null

  useEffect(() => {
    if (one?.expectedSha256) hashRecords(one.messages.map(toMessage)).then((h) => setVerified(h ? h === one.expectedSha256 : null))
  }, [one])

  const run = async () => {
    setBusy(true)
    setError('')
    try {
      const results = []
      for (const c of chats) if (picked.has(c.id)) results.push(await importChat(c, one ? me : c.meId))
      navigator.storage?.persist?.().catch(() => {})
      const added = results.reduce((s, r) => s + r.added, 0), had = results.reduce((s, r) => s + r.existing, 0)
      const conflicts = results.reduce((s, r) => s + r.conflicts, 0)
      toast(`Added ${n(added, 'message')}${had ? `. ${n(had, 'message')} already here were left as they were` : ''}${conflicts ? ` (${conflicts} differ in this file)` : ''}`)
      onDone(results.length === 1 ? results[0].id : undefined)
    } catch (e) { setError(explain(e)); setBusy(false) }
  }
  const needsMe = !!one && one.senders.length > 0 && !me
  const toggle = (id: string) => setPicked((s) => { const t = new Set(s); if (!t.delete(id)) t.add(id); return t })
  const check = (on: boolean) => <span className={`grid size-6 shrink-0 place-items-center rounded-full ${on ? 'bg-accent' : 'border border-white/30'}`}>{on && <Icon n="check" size={16} w={2.6} />}</span>

  return (
    <Sheet title="Import" onClose={onClose} left={<TextButton onClick={onClose}>Cancel</TextButton>}
      right={<TextButton bold disabled={busy || !picked.size || needsMe} onClick={run}>{busy ? 'Saving…' : 'Import'}</TextButton>}>
      {error && <Notice bad>{error}</Notice>}
      {one ? (
        <>
          <Group>
            <Row label="Chat">{one.name}</Row>
            <Row label="Messages">{one.messages.length.toLocaleString()}</Row>
            {one.annotations.length > 0 && <Row label="Local times">{one.annotations.length}</Row>}
            {verified !== null && <Row label="Original records">{verified ? 'Unchanged since export' : 'Changed since export'}</Row>}
          </Group>
          {verified === false && <Notice bad>The original messages in this archive don’t match its checksum. Someone or something edited the file after it was exported.</Notice>}
          {one.skipped.length > 0 && <Notice>{n(one.skipped.length, 'record')} can’t be shown ({[...new Set(one.skipped.map((s) => s.reason))].join('; ')}). They’re kept and included when you export.</Notice>}
          {one.droppedAnnotations > 0 && <Notice>{n(one.droppedAnnotations, 'local time')} in this file couldn’t be matched to a message and won’t be imported.</Notice>}
          {one.senders.length > 0 && (
            <Group title="Which one is you?" note="Your messages appear on the right.">
              {one.senders.slice(0, 50).map((s) => (
                <button key={s.id} type="button" aria-pressed={me === s.id} onClick={() => setMe(s.id)} className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2 text-left text-[17px]">
                  <Avatar id={s.id} name={s.name} size={34} /><span className="min-w-0 flex-1 truncate">{s.name}</span><span className="text-[15px] text-sub">{s.count.toLocaleString()}</span>{check(me === s.id)}
                </button>
              ))}
            </Group>
          )}
        </>
      ) : (
        <Group title={`${chats.length} chats in this export`} note={<button type="button" className="min-h-11 text-accent" onClick={() => setPicked(new Set(chats.map((c) => c.id)))}>Select all</button>}>
          {chats.map((c) => (
            <button key={c.id} type="button" aria-pressed={picked.has(c.id)} onClick={() => toggle(c.id)} className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left text-[17px]">
              <Avatar id={c.id} name={c.name} size={40} /><span className="min-w-0 flex-1"><span className="block truncate">{c.name}</span><span className="block text-[14px] text-sub">{n(c.messages.length, 'message')}</span></span>{check(picked.has(c.id))}
            </button>
          ))}
        </Group>
      )}
    </Sheet>
  )
}
