import { useEffect, useRef, useState, type ReactNode } from 'react'

const P: Record<string, string> = {
  back: 'M15 4.500 7.500 12l7.500 7.500', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6 6 18', down: 'M5 9l7 7 7-7', up: 'M5 15l7-7 7 7',
  search: 'M17 10.500a6.500 6.500 0 1 1-13 0 6.500 6.500 0 0 1 13 0ZM15.500 15.500 20 20',
  clip: 'M19.500 11.500 12 19a5 5 0 0 1-7-7l8-8a3.400 3.400 0 0 1 4.800 4.800l-7.900 7.900a1.700 1.700 0 0 1-2.400-2.400l7-7',
  mic: 'M12 3.500a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3ZM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3',
  sticker: 'M20 12.500V11a7 7 0 0 0-7-7h-2a7 7 0 0 0-7 7v2a7 7 0 0 0 7 7h1.500M20 12.500 12.500 20M20 12.500h-3a4.500 4.500 0 0 0-4.500 4.500v3',
  pencil: 'M4.500 19.500l1-4.500L16 4.500l3.500 3.500L9 18.500ZM14 6.500l3.500 3.500', check: 'M5 12.500l4.500 4.500L19 7.500',
  file: 'M7 3.500h7l4.500 4.500v12.500H7ZM14 3.500V8h4.500', photo: 'M4 5.500h16v13H4ZM4 16l5-5 4 4 2.500-2.500L20 17M15.500 9v.1', play: 'M8 5.500v13l11-6.500Z',
}
export const Icon = ({ n, size = 24, w = 1.8 }: { n: keyof typeof P & string; size?: number; w?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
    <path d={P[n]} />
  </svg>
)

const TINTS = [['#ff8a5e', '#e8484a'], ['#ffc65c', '#ef8a32'], ['#9d8cff', '#6b57e0'], ['#8fdc6b', '#3fae55'], ['#58dccb', '#24a7b4'], ['#63bdff', '#2f7fe6'], ['#ff94b8', '#dc4c8a']]
// Chat and sender ids for the same person differ only in prefix; strip it so colours agree.
const hue = (s: string) => [...s.replace(/^(tg|user|channel|chat)(?=\d)/, '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length
export const nameColor = (id: string) => TINTS[hue(id)][0]
export function Avatar({ id, name, size }: { id: string; name: string; size: number }) {
  const [a, b] = TINTS[hue(id)]
  const words = name.split(/\s+/).filter(Boolean)
  const initials = (words.length > 1 ? [words[0], words.at(-1)!] : words).map((w) => [...w][0]).join('').toUpperCase()
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full font-semibold" style={{ width: size, height: size, fontSize: size * 0.4, background: `linear-gradient(${a}, ${b})` }}>
      {initials || '?'}
    </span>
  )
}

export function Sheet({ title, onClose, left, right, children }: { title: string; onClose: () => void; left?: ReactNode; right?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => e.target === ref.current && onClose()}
      className="fixed inset-x-0 top-0 flex h-[var(--app-h,100dvh)] w-full flex-col justify-end">
      <div className="sheet mx-auto rail:mx-0 rail:w-[calc(100%-var(--rail))] flex max-h-[calc(100%-var(--safe-t)-12px)] w-full max-w-[560px] flex-col rounded-t-[26px] bg-sheet">
        <div className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-4 text-[17px]">
          <span>{left ?? <TextButton onClick={onClose}>Close</TextButton>}</span>
          <h2 className="font-semibold">{title}</h2>
          <span className="text-right">{right}</span>
        </div>
        <div className="scroller min-h-0 flex-1 px-4 pb-[calc(var(--safe-b)+20px)]">{children}</div>
      </div>
    </dialog>
  )
}

export const TextButton = ({ bold, ...p }: { bold?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" {...p} className={`min-h-11 text-accent disabled:text-sub/50 ${bold ? 'font-semibold' : ''} ${p.className ?? ''}`} />
)

export const Group = ({ title, note, children }: { title?: string; note?: ReactNode; children: ReactNode }) => (
  <section className="mt-5 first:mt-1">
    {title && <h3 className="mb-1.5 px-4 text-[13px] text-sub">{title}</h3>}
    <div className="overflow-hidden rounded-[22px] bg-cell [&>*+*]:border-t [&>*+*]:border-line">{children}</div>
    {note && <p className="mt-1.5 px-4 text-[13px] leading-[17px] text-sub">{note}</p>}
  </section>
)
const cell = 'flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-2 text-left text-[17px]'
export const Row = ({ label, children }: { label: ReactNode; children?: ReactNode }) => (
  <div className={cell}><span className="shrink-0">{label}</span><span className="min-w-0 text-right break-words text-sub">{children}</span></div>
)
export const Action = ({ danger, children, ...p }: { danger?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" {...p} className={`${cell} active:bg-white/5 disabled:opacity-40 ${danger ? 'text-danger' : 'text-accent'}`}>{children}</button>
)
/** Destructive actions need a second tap. */
export function Confirm({ label, confirm, onConfirm, disabled }: { label: string; confirm: string; onConfirm: () => void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false)
  return <Action danger disabled={disabled} onBlur={() => setArmed(false)} onClick={() => (armed ? onConfirm() : setArmed(true))}>{armed ? <b>{confirm}</b> : label}</Action>
}
export const PickFile = ({ label, onFiles, ...p }: { label: ReactNode; onFiles: (f: File[]) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'>) => (
  <label className={`${cell} text-accent focus-within:outline-2 focus-within:outline-accent active:bg-white/5`}>
    {label}
    <input type="file" {...p} className="sr-only" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f) }} />
  </label>
)
export const Notice = ({ children, bad }: { children: ReactNode; bad?: boolean }) => (
  <p role={bad ? 'alert' : undefined} className={`mt-3 rounded-2xl px-4 py-3 text-[15px] leading-5 ${bad ? 'bg-danger/15 text-[#ffb3ae]' : 'bg-local/10 text-local'}`}>{children}</p>
)

let push: (s: string) => void = () => {}
export const toast = (s: string) => push(s)
export function Toaster() {
  const [t, set] = useState<{ s: string; k: number } | null>(null)
  useEffect(() => { push = (s) => set({ s, k: Date.now() }) }, [])
  useEffect(() => { if (!t) return; const h = setTimeout(() => set(null), 3200); return () => clearTimeout(h) }, [t])
  return (
    <div role="status" className="pointer-events-none fixed inset-x-6 bottom-[calc(var(--safe-b)+76px)] z-50 flex justify-center">
      {t && <span key={t.k} className="glass rounded-[18px] px-4 py-2.5 text-center text-[15px] leading-5">{t.s}</span>}
    </div>
  )
}
