import { useMemo, useRef, useState, useLayoutEffect } from 'react'
import { formatDay, formatFull, formatTime } from '../lib/datetime'
import { explain } from '../lib/db'
import { buildTimeline, displayIso, movedDays, normalise, toSections, type Annotations } from '../lib/timeline'
import { tint } from '../lib/tint'
import type { Annotation, Message } from '../lib/types'
import { ChatCtx, Days, type ChatContext } from './Conversation'
import { Action, Group, Notice, Row, Sheet, TextButton } from './ui'

export function Editor({ msg, messages, annotations, ctx, wall, onSave, onClose }: {
  msg: Message; messages: Message[]; annotations: Annotations; ctx: ChatContext; wall: { className: string; style: React.CSSProperties }
  onSave: (v: { date?: string; time?: string } | undefined) => Promise<void>; onClose: () => void
}) {
  const saved = annotations.get(msg.uid)
  const origDate = msg.iso.slice(0, 10), origTime = msg.iso.slice(11, 16)
  const [date, setDate] = useState(saved?.date ?? origDate)
  const [time, setTime] = useState(saved?.time ?? origTime)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const draft = normalise(msg.iso, date, time)
  const changed = draft?.date !== saved?.date || draft?.time !== saved?.time

  const { sections } = useMemo(() => {
    const next = new Map(annotations)
    if (draft) next.set(msg.uid, { chatId: ctx.chatId, uid: msg.uid, ...draft } as Annotation)
    else next.delete(msg.uid)
    const items = buildTimeline(messages, next)
    const i = items.findIndex((x) => x.msg.uid === msg.uid)
    return { sections: toSections(items, movedDays(items), i - 3, i + 4) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, annotations, msg.uid, draft?.date, draft?.time])

  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-uid="${CSS.escape(msg.uid)}"]`)
    if (el && box.current) {
      const b = box.current.getBoundingClientRect(), r = el.getBoundingClientRect()
      box.current.scrollTop += r.top - b.top - (b.height - r.height) / 2
    }
    tint(box.current)
  }, [sections, msg.uid])

  const commit = async (v: { date?: string; time?: string } | undefined) => {
    setBusy(true)
    try { await onSave(v) } catch (e) { setError(explain(e)); setBusy(false) }
  }
  const field = 'min-w-[118px] rounded-xl bg-white/10 px-3 py-1.5 text-right'
  return (
    <Sheet title="Display time" onClose={onClose} left={<TextButton onClick={onClose}>Cancel</TextButton>}
      right={<TextButton bold disabled={!changed || busy} onClick={() => commit(draft)}>Save</TextButton>}>
      <div className={`relative h-[212px] overflow-clip rounded-[22px] ${wall.className}`} style={wall.style}>
       <div ref={box} aria-label="Preview" role="group" className="h-full overflow-hidden">
        <div className="pointer-events-none pb-3" inert>
          <ChatCtx value={{ ...ctx, onSelect: undefined, onJump: undefined }}><Days sections={sections} flash={null} /></ChatCtx>
        </div>
       </div>
      </div>
      {error && <Notice bad>{error}</Notice>}
      <Group title="Local display" note="Saved only on this device and always marked “local” in the chat. The original is never changed.">
        <label className="flex min-h-[52px] items-center justify-between gap-3 px-4 text-[17px]">Date
          <input type="date" required min="1900-01-01" max="2100-12-31" value={date} onChange={(e) => setDate(e.target.value || origDate)} className={`${field} ${draft?.date ? 'text-local' : ''}`} />
        </label>
        <label className="flex min-h-[52px] items-center justify-between gap-3 px-4 text-[17px]">Time
          <input type="time" required value={time} onChange={(e) => setTime(e.target.value || origTime)} className={`${field} ${draft?.time ? 'text-local' : ''}`} />
        </label>
        {draft?.date && <Action onClick={() => setDate(origDate)}>Reset date to {formatDay(origDate)}</Action>}
        {draft?.time && <Action onClick={() => setTime(origTime)}>Reset time to {formatTime(msg.iso)}</Action>}
      </Group>
      <Group title="Original from Telegram export">
        <Row label="Sent">{formatFull(msg.iso)}</Row>
        <Row label="From">{msg.fromName}</Row>
        <Row label="Message ID">{msg.id}</Row>
        {msg.media && <Row label="Media">{msg.media.path ?? 'Not in export'}</Row>}
      </Group>
      {saved && <Group title={`Saved local time: ${formatFull(displayIso(msg.iso, saved))}`}><Action danger disabled={busy} onClick={() => commit(undefined)}>Remove and use original time</Action></Group>}
    </Sheet>
  )
}
