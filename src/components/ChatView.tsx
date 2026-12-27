import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { explain, getSetting, loadChat, removeAnnotation, saveAnnotation } from '../lib/db'
import { buildTimeline, movedDays, toSections } from '../lib/timeline'
import { tint } from '../lib/tint'
import { ChatCtx, Days, releaseMedia, type ChatContext } from './Conversation'
import { Editor } from './Editor'
import { Info } from './Info'
import { Avatar, Icon, Notice, TextButton, toast } from './ui'

type Loaded = NonNullable<Awaited<ReturnType<typeof loadChat>>>
const PAGE = 80, EDGE = 1400

export function ChatView({ id, back }: { id: string; back: () => void }) {
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState('')
  const [wallUrl, setWallUrl] = useState<string>()
  const [panel, setPanel] = useState<{ kind: 'info' } | { kind: 'edit'; uid: string } | null>(null)
  const [query, setQuery] = useState<string | null>(null)
  const [hit, setHit] = useState(0)
  const [range, setRange] = useState<{ start: number; end: number }>({ start: 0, end: 0 })
  const [flash, setFlash] = useState<string | null>(null)
  const [away, setAway] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const target = useRef<string | null>(null)
  const growing = useRef<number | null>(null) // scrollHeight before rows were appended below

  const reload = useCallback(async () => {
    const d = await loadChat(id)
    if (d) setData(d)
    else setError('This chat isn’t on this device.')
  }, [id])
  useEffect(() => { reload().catch((e) => setError(explain(e))) }, [reload])
  useEffect(() => releaseMedia, [])

  const setWall = useCallback((b: Blob | undefined) => setWallUrl((old) => { if (old) URL.revokeObjectURL(old); return b && URL.createObjectURL(b) }), [])
  useEffect(() => { getSetting<Blob>('wallpaper').then(setWall).catch(() => {}) }, [setWall])

  const items = useMemo(() => (data ? buildTimeline(data.messages, data.annotations) : []), [data])
  const moved = useMemo(() => movedDays(items), [items])
  const byUid = useMemo(() => new Map(data?.messages.map((m) => [m.uid, m])), [data])
  const count = items.length
  useEffect(() => { if (count) setRange((r) => (r.end ? r : { start: Math.max(0, count - PAGE), end: count })) }, [count])
  const sections = useMemo(() => toSections(items, moved, range.start, range.end), [items, moved, range])

  const jump = useCallback((uid: string) => {
    const i = items.findIndex((x) => x.msg.uid === uid)
    if (i < 0) return
    target.current = uid
    setRange((r) => (i >= r.start + 5 && i < r.end - 5 ? { ...r } : { start: Math.max(0, i - 40), end: Math.min(items.length, i + 40) }))
    setFlash(null)
    requestAnimationFrame(() => setFlash(uid))
  }, [items])

  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    if (target.current) {
      const node = el.querySelector(`[data-uid="${CSS.escape(target.current)}"]`)
      if (node) { node.scrollIntoView({ block: 'center' }); target.current = null }
    } else if (growing.current !== null) el.scrollTop -= el.scrollHeight - growing.current
    growing.current = null
    tint(el)
  }, [sections, data?.chat.meId])
  // Late layout changes (images loading, rotation, the keyboard) move bubbles without a scroll event.
  const loaded = !!data
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const o = new ResizeObserver(() => tint(el))
    o.observe(el)
    o.observe(el.firstElementChild!)
    return () => o.disconnect()
  }, [loaded])

  // The scroller is column-reverse: scrollTop is 0 at the newest message and negative above it,
  // so older pages can be added on top without the view moving.
  const onScroll = () => {
    const el = scroller.current!
    tint(el)
    const below = -el.scrollTop, above = el.scrollHeight - el.clientHeight - below
    setAway(below > 500 || range.end < count)
    if (above < EDGE && range.start > 0) setRange((r) => ({ ...r, start: Math.max(0, r.start - PAGE) }))
    else if (below < EDGE && range.end < count && growing.current === null) {
      growing.current = el.scrollHeight
      setRange((r) => ({ ...r, end: Math.min(count, r.end + PAGE) }))
    }
  }
  const toBottom = () => {
    setRange({ start: Math.max(0, count - PAGE), end: count })
    requestAnimationFrame(() => scroller.current?.scrollTo({ top: 0 }))
    setAway(false)
  }

  const q = useDeferredValue(query?.trim().toLowerCase() ?? '')
  const hits = useMemo(() => (q ? items.filter((i) => i.msg.text.toLowerCase().includes(q)).map((i) => i.msg.uid).reverse() : []), [q, items])
  const step = (d: number) => { if (!hits.length) return; const n = (hit + d + hits.length) % hits.length; setHit(n); jump(hits[n]) }
  useEffect(() => { setHit(0); if (hits[0]) jump(hits[0]) }, [hits]) // eslint-disable-line react-hooks/exhaustive-deps

  const locals = useMemo(() => items.filter((i) => i.local).map((i) => i.msg.uid).reverse(), [items])
  const localAt = useRef(-1)

  const onSelect = useCallback((uid: string) => setPanel({ kind: 'edit', uid }), [])
  const group = !!data && !['personal_chat', 'bot_chat', 'saved_messages'].includes(data.chat.type)
  const ctx = useMemo<ChatContext>(() => ({ chatId: id, meId: data?.chat.meId ?? null, group, media: data?.media ?? new Set(), byUid, onSelect, onJump: jump }), [id, data, group, byUid, onSelect, jump])
  const wall = { className: `wall ${wallUrl ? 'custom' : ''}`, style: (wallUrl ? { '--wall-img': `url(${wallUrl})` } : {}) as React.CSSProperties }

  // After a save the message may sit somewhere else entirely, so follow it once the new order has rendered.
  const follow = useRef<string | null>(null)
  useEffect(() => { if (follow.current) { const u = follow.current; follow.current = null; jump(u) } }, [items, jump])

  if (!data)
    return <main className="h-full bg-black px-4 pt-[calc(var(--safe-t)+8px)]"><TextButton onClick={back}>‹ Chats</TextButton>{error && <Notice bad>{error}</Notice>}</main>

  const editing = panel?.kind === 'edit' ? byUid.get(panel.uid) : undefined
  const top = `calc(var(--safe-t) + var(--head) + ${locals.length ? 44 : 0}px)`
  const rail = 'rail:absolute rail:right-[calc((var(--rail)-48px)/2+4px)] rail:size-12'
  const round = 'glass grid size-11 shrink-0 place-items-center rounded-full'
  return (
    <main className={`relative h-full overflow-hidden ${wall.className}`} style={wall.style}>
      <div ref={scroller} onScroll={onScroll} data-testid="scroller" className="scroller absolute inset-0 flex flex-col-reverse">
        <div className="flex min-h-[calc(100%+1px)] shrink-0 flex-col justify-end pr-[var(--rail)] pb-[calc(var(--safe-b)+66px)] rail:pb-[calc(max(var(--safe-b),28px)+54px)]" style={{ paddingTop: top }}>
          <ChatCtx value={ctx}><Days sections={sections} flash={flash} sticky={top} /></ChatCtx>
        </div>
      </div>

      <header className="absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/75 via-black/45 to-transparent px-2.5 pt-[calc(var(--safe-t)+4px)] pb-3 rail:pt-[calc(var(--safe-t)+12px)] rail:pr-[calc(var(--rail)+10px)]">
        {query === null ? (
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rail:flex rail:justify-center">
            <button type="button" aria-label="Back to chats" onClick={back} className={`${round} ${rail} rail:top-[var(--rail-top)]`}><Icon n="back" w={2.2} /></button>
            <button type="button" onClick={() => setPanel({ kind: 'info' })} className="glass flex h-11 max-w-[60vw] min-w-0 rail:min-w-[178px] flex-col items-center justify-center rounded-full px-5">
              <span className="max-w-full truncate text-[16px] leading-[19px] font-semibold">{data.chat.name}</span>
              <span className="text-[12px] leading-[15px] text-white/60">offline archive</span>
            </button>
            <span className="flex justify-end gap-2">
              <button type="button" aria-label="Search" onClick={() => setQuery('')} className={`${round} ${rail} rail:top-[calc(var(--rail-top)+120px)]`}><Icon n="search" size={22} w={2} /></button>
              <button type="button" aria-label="Chat info" onClick={() => setPanel({ kind: 'info' })} className={`grid size-11 place-items-center rounded-full max-[359px]:hidden ${rail} rail:top-[calc(var(--rail-top)+60px)] rail:bg-[#2b2b2e]`}><Avatar id={data.chat.id} name={data.chat.name} size={38} /></button>
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <label className="glass flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full px-3.5"><Icon n="search" size={20} />
              <input autoFocus type="search" enterKeyHint="search" placeholder="Search this chat" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && step(1)} className="min-w-0 flex-1 bg-transparent text-[17px] outline-none" />
            </label>
            <button type="button" aria-label="Close search" onClick={() => setQuery(null)} className={round}><Icon n="close" size={22} /></button>
          </div>
        )}
        {locals.length > 0 && (
          <button type="button" onClick={() => { localAt.current = (localAt.current + 1) % locals.length; jump(locals[localAt.current]) }}
            className="glass mx-auto mt-2 flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-medium text-local">
            <Icon n="pencil" size={14} w={2.2} />{locals.length === 1 ? '1 message has a local time' : `${locals.length} messages have local times`}
          </button>
        )}
      </header>

      {away && <button type="button" aria-label="Go to latest" onClick={toBottom} className={`${round} absolute right-2.5 bottom-[calc(var(--safe-b)+66px)] z-20 rail:right-[26px] rail:bottom-[calc(max(var(--safe-b),28px)+52px)] rail:size-10`}><Icon n="down" /></button>}

      <footer className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/60 to-transparent px-2.5 pt-3 pb-[calc(max(var(--safe-b),8px)+2px)] rail:px-[26px] rail:pb-[max(var(--safe-b),28px)]">
        {query !== null ? (
          <div className="flex items-center gap-2">
            <span role="status" className="glass flex h-11 flex-1 items-center rounded-full px-4 text-[15px]">{!q ? 'Type to search' : hits.length ? `${hit + 1} of ${hits.length}` : 'No messages found'}</span>
            <button type="button" aria-label="Older result" disabled={!hits.length} onClick={() => step(1)} className={round}><Icon n="up" /></button>
            <button type="button" aria-label="Newer result" disabled={!hits.length} onClick={() => step(-1)} className={round}><Icon n="down" /></button>
          </div>
        ) : (
          // Visual only: nothing can be typed or sent from an archive.
          <div aria-hidden data-testid="composer" className="flex items-center gap-1.5" onClick={() => toast('This is a read-only archive, so messages can’t be sent.')}>
            <span className={`${round} !size-10`}><Icon n="clip" size={28} w={1.5} /></span>
            <span className="glass flex h-10 flex-1 items-center justify-between rounded-full pr-[9px] pl-3 text-[14px] text-white/45">Message<Icon n="sticker" /></span>
            <span className={`${round} !size-10`}><Icon n="mic" size={28} w={1.5} /></span>
          </div>
        )}
      </footer>

      {panel?.kind === 'info' && <Info chat={data.chat} messages={data.messages} annotations={data.annotations} media={data.media} hasWallpaper={!!wallUrl}
        reload={reload} onWallpaper={setWall} onEdit={onSelect} onDeleted={back} onClose={() => setPanel(null)} />}
      {editing && <Editor key={editing.uid} msg={editing} messages={data.messages} annotations={data.annotations} ctx={ctx} wall={wall} onClose={() => setPanel(null)}
        onSave={async (v) => {
          const next = new Map(data.annotations)
          if (v) next.set(editing.uid, await saveAnnotation(id, editing.uid, v))
          else { await removeAnnotation(id, editing.uid); next.delete(editing.uid) }
          follow.current = editing.uid
          setData({ ...data, annotations: next })
          setPanel(null)
        }} />}
    </main>
  )
}
