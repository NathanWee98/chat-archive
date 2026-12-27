import { useCallback, useEffect, useState } from 'react'
import { formatListDate } from '../lib/datetime'
import { explain, listChats } from '../lib/db'
import { sampleExport } from '../lib/sample'
import { parseFile } from '../lib/telegram'
import type { ChatRecord, ParsedChat } from '../lib/types'
import { ImportSheet } from './ImportSheet'
import { Avatar, Icon, Notice } from './ui'

const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export function ChatList({ open }: { open: (id: string) => void }) {
  const [chats, setChats] = useState<ChatRecord[] | null>(null)
  const [parsed, setParsed] = useState<ParsedChat[] | null>(null)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const refresh = useCallback(() => listChats().then(setChats).catch((e) => { setChats([]); setError(explain(e)) }), [])
  useEffect(() => { refresh() }, [refresh])

  const read = async (get: () => Promise<string> | string) => {
    setError(''); setReading(true)
    try { setParsed(parseFile(await get())) } catch (e) { setError(explain(e)) } finally { setReading(false) }
  }
  const picker = (
    <input type="file" accept=".json,application/json" aria-label="Import Telegram JSON" className="sr-only"
      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) read(() => f.text()) }} />
  )
  return (
    <main className="flex h-full flex-col relative bg-black pt-[var(--safe-t)] pr-[var(--rail)] rail:pt-[calc(var(--safe-t)+6px)]">
      <header className="flex h-14 shrink-0 items-center justify-center px-4">
        <h1 className="text-[16.5px] font-semibold">Chats</h1>
        <label className="absolute right-3 z-10 grid size-11 place-items-center rounded-full bg-accent rail:top-[calc(var(--rail-top)+60px)] rail:right-[calc((var(--rail)-48px)/2+4px)] rail:size-12 focus-within:outline-2 focus-within:outline-accent"><Icon n="plus" />{picker}</label>
      </header>
      <div className="scroller min-h-0 flex-1 pb-[calc(var(--safe-b)+16px)]">
        <div className="px-4 pb-3 empty:hidden">
          {reading && <p role="status" className="py-3 text-sub">Reading file…</p>}
          {error && <Notice bad>{error}</Notice>}
          {!installed() && <Notice>Add this page to your Home Screen before importing: tap Share, then Add to Home Screen. The installed app keeps its own storage, so chats imported here won’t appear there.</Notice>}
        </div>
        {chats?.length === 0 && (
          <div className="px-8 pt-14 text-center">
            <h2 className="text-[20px] font-semibold">No chats yet</h2>
            <p className="mt-2 text-[16px] leading-[22px] text-sub">In Telegram Desktop, open a chat, choose Export chat history and set the format to JSON. Save result.json to Files, then import it here. It stays on this device.</p>
            <label className="mt-6 flex h-[50px] items-center justify-center rounded-full bg-accent text-[17px] font-semibold focus-within:outline-2 focus-within:outline-white">Import a chat{picker}</label>
            <button type="button" className="mt-2 h-11 text-[16px] text-accent" onClick={() => read(sampleExport)}>Try a sample chat</button>
          </div>
        )}
        <ul>
          {chats?.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => open(c.id)} className="flex w-full items-center gap-[10px] pl-4 text-left active:bg-white/8">
                <Avatar id={c.id} name={c.name} size={60} />
                <span className="h-[76px] min-w-0 flex-1 border-b border-line py-2 rail:mr-4 pr-4 rail:pr-0">
                  <span className="flex items-baseline justify-between gap-2"><b className="truncate text-[16px] leading-5 font-semibold">{c.name}</b>{c.last && <span className="shrink-0 text-[14px] text-sub">{formatListDate(c.last.iso)}</span>}</span>
                  <span className="line-clamp-2 text-[15px] leading-5 text-sub">{c.last?.text}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {parsed && <ImportSheet chats={parsed} onClose={() => setParsed(null)} onDone={(id) => { setParsed(null); refresh(); if (id) open(id) }} />}
    </main>
  )
}
