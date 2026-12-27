import { createContext, memo, useContext, useEffect, useState, type ReactNode } from 'react'
import { formatDay, formatDuration, formatTime } from '../lib/datetime'
import { getMedia } from '../lib/db'
import { summary } from '../lib/telegram'
import type { Row, Section } from '../lib/timeline'
import type { Entity, Media, Message } from '../lib/types'
import { Avatar, Icon, nameColor } from './ui'

export interface ChatContext {
  chatId: string
  meId: string | null
  group: boolean
  media: ReadonlySet<string>
  byUid: ReadonlyMap<string, Message>
  onSelect?: (uid: string) => void
  onJump?: (uid: string) => void
}
export const ChatCtx = createContext<ChatContext>(null!)

const urls = new Map<string, string>()
export const releaseMedia = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls.clear() }
function useMediaUrl(path: string | null): string | undefined {
  const { chatId, media } = useContext(ChatCtx)
  const key = path && media.has(path) ? `${chatId}/${path}` : null
  const [, bump] = useState(0)
  useEffect(() => {
    if (!key || urls.has(key)) return
    let live = true
    getMedia(chatId, path!).then((b) => {
      if (!b || !live) return
      if (!urls.has(key)) urls.set(key, URL.createObjectURL(b))
      bump((n) => n + 1)
    }).catch(() => {})
    return () => { live = false }
  }, [key, chatId, path])
  return key ? urls.get(key) : undefined
}

const safeHref = (e: Entity): string | undefined => {
  if (e.type === 'text_link') return /^(https?|mailto|tel):/i.test(e.href ?? '') ? e.href : undefined
  if (e.type === 'link') return /^https?:/i.test(e.text) ? e.text : /^[\w-]+\.[\w.-]+/.test(e.text) ? `https://${e.text}` : undefined
  if (e.type === 'email') return `mailto:${e.text}`
  return undefined
}
function Rich({ e }: { e: Entity }) {
  const [shown, show] = useState(false)
  const href = safeHref(e)
  if (href) return <a href={href} target="_blank" rel="noreferrer noopener" className="link" onClick={(x) => x.stopPropagation()}>{e.text}</a>
  switch (e.type) {
    case 'bold': return <b className="font-semibold">{e.text}</b>
    case 'italic': return <i>{e.text}</i>
    case 'underline': return <u>{e.text}</u>
    case 'strikethrough': return <s>{e.text}</s>
    case 'code': return <code className="font-mono text-[15px]">{e.text}</code>
    case 'pre': return <code className="my-1 block rounded-lg bg-black/25 px-2 py-1 font-mono text-[14px] leading-5">{e.text}</code>
    case 'blockquote': return <span className="my-1 block rounded-md border-l-[3px] border-white/60 bg-white/10 px-2 py-0.5">{e.text}</span>
    case 'spoiler': return shown ? <>{e.text}</> : <button type="button" aria-label="Show spoiler" className="rounded bg-white/25 text-transparent" onClick={(x) => { x.stopPropagation(); show(true) }}>{e.text}</button>
    case 'mention': case 'mention_name': case 'hashtag': case 'cashtag': case 'bot_command': case 'text_link': case 'link': case 'phone':
      return <span className="link">{e.text}</span>
    default: return <>{e.text}</>
  }
}

const bytes = (n?: number) => (!n ? '' : n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`)

function MediaView({ m }: { m: Media }) {
  const url = useMediaUrl(m.path)
  const thumb = useMediaUrl(m.thumb)
  const visual = m.kind !== 'voice' && m.kind !== 'audio' && m.kind !== 'file'
  if (visual) {
    const round = m.kind === 'video_message'
    const w = m.width || 4, h = m.height || 3
    const box = m.kind === 'sticker' ? 180 : round ? 200 : 300
    const width = m.kind === 'sticker' || round ? box : Math.max(120, Math.min(box, (370 * w) / h))
    const style = { width, aspectRatio: round ? '1' : `${w} / ${h}` }
    const cls = `block max-w-full object-cover ${round ? 'rounded-full' : m.kind === 'sticker' ? '' : 'photo'}`
    const isVideo = m.kind === 'video' || round || (m.kind === 'animation' && /\.(mp4|mov|webm)$/i.test(m.path ?? '')) || (m.kind === 'sticker' && /\.webm$/i.test(m.path ?? ''))
    if (url && isVideo) return <video src={url} poster={thumb} controls playsInline preload="metadata" style={style} className={cls} onClick={(e) => e.stopPropagation()} />
    const img = isVideo ? thumb : /\.tgs$/i.test(m.path ?? '') ? thumb : (url ?? thumb)
    if (img) return <img src={img} alt={m.name} style={style} className={cls} draggable={false} />
    if (m.kind === 'sticker' && m.emoji) return <span className="block text-[92px] leading-[110px]" role="img" aria-label="Sticker">{m.emoji}</span>
    return (
      <span style={style} className={`${cls} flex flex-col items-center justify-center gap-1 overflow-hidden bg-black/30 px-3 text-center text-[13px] leading-4 text-white/65`}>
        <Icon n={isVideo ? 'play' : 'photo'} size={30} />
        <span className="max-w-full truncate">{m.path?.split('/').pop() ?? `${m.name} not in export`}</span>
      </span>
    )
  }
  if (url && m.kind !== 'file') return <audio src={url} controls preload="metadata" className="h-11 w-[250px] max-w-full" onClick={(e) => e.stopPropagation()} />
  const body = (
    <>
      {thumb ? <img src={thumb} alt="" className="size-[74px] shrink-0 rounded-[8px] object-cover" /> : <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white/20"><Icon n={m.kind === 'file' ? 'file' : 'play'} size={22} /></span>}
      <span className="min-w-0 pr-2">
        <span className="block truncate text-[14px] leading-[18px] file-name">{m.kind === 'voice' ? 'Voice message' : m.name}</span>
        <span className="block text-[11px] leading-[14px] text-white/50">{[m.duration ? formatDuration(m.duration) : '', bytes(m.size), url ? '' : m.path ? 'file not added' : 'not in export'].filter(Boolean).join(' · ')}</span>
      </span>
    </>
  )
  return url ? <a href={url} download={m.name} className="flex items-center gap-2.5 py-0.5" onClick={(e) => e.stopPropagation()}>{body}</a> : <span className="flex items-center gap-2.5 py-0.5">{body}</span>
}

/** Locally edited times always carry the pencil, the word “local” and the amber colour. */
function Meta({ row, out }: { row: Row; out: boolean }) {
  return (
    <span className={`inline-flex items-center gap-[3px] text-[length:var(--time-size)] leading-[11px] tracking-[0.2px] whitespace-nowrap ${row.local ? 'font-semibold text-local' : 'text-white/50'}`}>
      {row.msg.edited && <span className="font-normal text-white/50">edited</span>}
      {row.local && <><Icon n="pencil" size={10} w={2.6} /><span>local</span></>}
      <span>{formatTime(row.iso)}</span>
      {out && <span className="-mr-0.5 text-white"><Icon n="check" size={12} w={1.9} /></span>}
    </span>
  )
}

const Tail = () => <svg viewBox="0 0 24 20" className="tail" aria-hidden><path d="M0 20V0h17v6c0 6.500 2 10.500 6.400 12.700.8.4.6 1.300-.4 1.300-4 .1-7.600-.9-10.300-3.200C10 19 6 20 0 20Z" /></svg>

const Bubble = memo(function Bubble({ row, flash }: { row: Row; flash?: boolean }) {
  const c = useContext(ChatCtx)
  const { msg: m, first, last } = row
  if (m.service)
    return <div data-uid={m.uid} className={`flex justify-center px-10 pt-[7px] pb-[3px] ${flash ? 'flash' : ''}`}><span className="pill rounded-[11px] px-2 py-[4px] text-center text-[10.5px] leading-[14px] font-medium">{m.service}</span></div>

  const out = m.fromId === c.meId
  const reply = m.replyTo ? c.byUid.get(m.replyTo) : undefined
  const visual = !!m.media && !['voice', 'audio', 'file'].includes(m.media.kind)
  const bare = !!m.media && ['sticker', 'video_message'].includes(m.media.kind)
  const body = m.text || m.extra
  const overlay = visual && !body && !m.reactions.length
  const head: ReactNode[] = []
  if (c.group && !out && first && !bare) head.push(<span key="n" className="block truncate text-[13px] leading-[17px] font-semibold" style={{ color: nameColor(m.fromId) }}>{m.fromName}</span>)
  if (m.forwardedFrom) head.push(<span key="f" className="block text-[13px] leading-[17px] text-white/80">Forwarded from <b className="font-semibold">{m.forwardedFrom}</b></span>)
  if (m.replyTo) head.push(
    <button key="r" type="button" disabled={!reply} onClick={(e) => { e.stopPropagation(); if (reply) c.onJump?.(reply.uid) }}
      className="quote mt-1 mb-1 block w-full min-w-[120px] overflow-hidden rounded-[5px] border-l-[3px] px-[7px] py-[3px] text-left text-[12px] leading-[14.5px]">
      <b className="quote-name block truncate font-semibold">{reply?.fromName ?? 'Reply'}</b>
      <span className="block truncate text-white/90">{reply ? summary(reply) : 'Message not in this export'}</span>
    </button>)

  const select = c.onSelect && (() => c.onSelect!(m.uid))
  return (
    <div data-uid={m.uid} className={`flex items-end gap-1.5 px-2.5 ${first ? 'pt-[6.8px]' : 'pt-[2.2px]'} ${out ? 'justify-end' : ''} ${flash ? 'flash' : ''}`}>
      {c.group && !out && (last ? <Avatar id={m.fromId} name={m.fromName} size={34} /> : <span className="w-[34px] shrink-0" />)}
      <div role={select && 'button'} tabIndex={select && 0} aria-label={select && `${m.fromName}: ${summary(m)}, ${row.local ? 'locally edited time ' : ''}${formatTime(row.iso)}. Edit display time`}
        onClick={select} onKeyDown={select && ((e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select() } })}
        className={`bubble ${bare ? '' : out ? 'out' : 'in'} ${first ? 'first' : ''} ${last ? 'last' : ''} ${c.group && !out ? 'max-w-[calc(100%-60px)]' : 'max-w-[calc(100%-36px)]'}`}>
        {last && !bare && <Tail />}
        {head.length > 0 && <div className="px-2.5 pt-1.5">{head}</div>}
        {m.media && <div className={visual ? (bare ? '' : `p-px ${head.length ? 'below' : ''} ${body || m.reactions.length ? 'above' : ''}`) : 'px-2.5 pt-1.5'}><MediaView m={m.media} /></div>}
        {body && <div className={`msg flex flex-col justify-center px-2.5 ${m.reactions.length ? 'pt-[5px]' : head.length ? 'pb-[5px]' : 'min-h-[33px] py-[5px]'}`}>
          <div className="flow-root">
            {m.text ? m.entities.map((e, i) => <Rich key={i} e={e} />) : m.extra}
            {/* Reserves room for the time: beside the last line if it fits, else a short row of its own. */}
            {!m.reactions.length && <span className="invisible float-right ml-[7px] h-[11px]" aria-hidden><Meta row={row} out={out} /></span>}
          </div>
        </div>}
        {m.reactions.length > 0 && <div className="flex flex-wrap items-end gap-1 px-2.5 pt-1 pb-1.5">
          {m.reactions.map((r, i) => <span key={i} className="rounded-full bg-white/15 px-2.5 py-[3px] text-[15px] leading-6">{r.emoji} {r.count > 1 && <span className="text-[12px]">{r.count}</span>}</span>)}
          <span className="ml-auto pl-2"><Meta row={row} out={out} /></span>
        </div>}
        {!body && !m.reactions.length && !visual && <div className="-mt-1 px-2.5 pb-1 text-right leading-[14px]"><Meta row={row} out={out} /></div>}
        {body && !m.reactions.length && <span className="absolute right-2.5 bottom-[6px] leading-[11px]"><Meta row={row} out={out} /></span>}
        {overlay && <span className="absolute right-[6px] bottom-[6px] rounded-full bg-black/45 px-[7px] py-[2px] leading-[11px]"><Meta row={row} out={out} /></span>}
      </div>
    </div>
  )
})

export function Days({ sections, flash, sticky }: { sections: Section[]; flash?: string | null; sticky?: string }) {
  return sections.map((s) => (
    <section key={s.day} aria-label={formatDay(s.day)}>
      <div className={`pointer-events-none z-10 flex justify-center pt-[10px] pb-[3px] ${sticky ? 'sticky' : ''}`} style={{ top: sticky }}>
        <span data-day={s.day} className={`pill inline-flex items-center gap-1 rounded-full px-[6px] py-[4px] text-[10.5px] leading-[14px] font-medium ${s.allMoved ? 'text-local' : ''}`}>
          {s.allMoved && <Icon n="pencil" size={12} w={2.4} />}
          {formatDay(s.day)}{s.allMoved && ' · local date'}
        </span>
      </div>
      {s.rows.map((r) => <Bubble key={r.msg.uid} row={r} flash={flash === r.msg.uid} />)}
    </section>
  ))
}
