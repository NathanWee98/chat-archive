import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { sha256 } from './hash'
import { compareOriginal } from './timeline'
import { summary, toMessage } from './telegram'
import type { Annotation, ChatRecord, Message, ParsedChat, StoredMessage } from './types'

interface Schema extends DBSchema {
  chats: { key: string; value: ChatRecord }
  messages: { key: [string, string]; value: StoredMessage } // insert-only: this module never calls put() on it
  annotations: { key: [string, string]; value: Annotation }
  media: { key: [string, string]; value: { chatId: string; path: string; blob: Blob } }
  settings: { key: string; value: unknown }
}

let handle: Promise<IDBPDatabase<Schema>> | undefined
const db = () =>
  (handle ??= openDB<Schema>('chat-archive', 1, {
    upgrade(d) {
      d.createObjectStore('chats', { keyPath: 'id' })
      d.createObjectStore('messages', { keyPath: ['chatId', 'uid'] })
      d.createObjectStore('annotations', { keyPath: ['chatId', 'uid'] })
      d.createObjectStore('media', { keyPath: ['chatId', 'path'] })
      d.createObjectStore('settings')
    },
    // iOS can drop the connection while the app is suspended; reopen on next use.
    terminated() { handle = undefined },
  }).catch((e) => { handle = undefined; throw e }))

const ofChat = (id: string) => IDBKeyRange.bound([id], [id, []])

export const listChats = async () =>
  (await (await db()).getAll('chats')).sort((a, b) => (b.last?.iso ?? '').localeCompare(a.last?.iso ?? ''))
export const getChat = async (id: string) => (await db()).get('chats', id)

export const hashRecords = (messages: Message[]) => sha256(messages.map((m) => JSON.stringify(m.raw)).join('\n'))

export async function loadChat(id: string) {
  const d = await db()
  const [chat, stored, anns, mediaKeys] = await Promise.all([
    d.get('chats', id), d.getAll('messages', ofChat(id)), d.getAll('annotations', ofChat(id)), d.getAllKeys('media', ofChat(id)),
  ])
  if (!chat) return null
  return {
    chat,
    messages: stored.map(toMessage).sort(compareOriginal),
    annotations: new Map(anns.map((a) => [a.uid, a])),
    media: new Set(mediaKeys.map((k) => k[1])),
  }
}

export interface ImportResult { id: string; added: number; existing: number; conflicts: number; annotations: number }

/** All-or-nothing import. Messages already stored win: neither they nor existing annotations are replaced. */
export async function importChat(p: ParsedChat, meId: string | null): Promise<ImportResult> {
  const d = await db()
  // Hash first: awaiting anything but IndexedDB inside a transaction would close it.
  const before = await d.getAll('messages', ofChat(p.id))
  const have = new Map(before.map((m) => [m.uid, m]))
  const fresh = p.messages.filter((m) => !have.has(m.uid))
  const conflicts = p.messages.filter((m) => have.has(m.uid) && JSON.stringify(have.get(m.uid)!.raw) !== JSON.stringify(m.raw)).length
  const all = [...before, ...fresh].map(toMessage).sort(compareOriginal)
  const hash = await hashRecords(all)
  const lastMsg = all.at(-1)

  const tx = d.transaction(['chats', 'messages', 'annotations'], 'readwrite')
  const done = tx.done
  try {
    const old = await tx.objectStore('chats').get(p.id)
    const annKeys = new Set((await tx.objectStore('annotations').getAllKeys(ofChat(p.id))).map((k) => k[1]))
    const newAnns = p.annotations.filter((a) => !annKeys.has(a.uid))
    await Promise.all([
      ...fresh.map((m) => tx.objectStore('messages').add(m)),
      ...newAnns.map((a) => tx.objectStore('annotations').add(a)),
      tx.objectStore('chats').put({
        id: p.id, name: p.name, type: p.type, header: old?.header ?? p.header, meId,
        importedAt: old?.importedAt ?? new Date().toISOString(), sha256: hash, messageCount: all.length,
        skipped: old && !fresh.length ? old.skipped : p.skipped,
        last: lastMsg ? { text: summary(lastMsg).slice(0, 160), iso: lastMsg.iso } : null,
      }),
    ])
    await done
    return { id: p.id, added: fresh.length, existing: p.messages.length - fresh.length, conflicts, annotations: newAnns.length }
  } catch (e) {
    done.catch(() => {})
    try { tx.abort() } catch { /* already aborted */ }
    throw e
  }
}

export async function setMe(id: string, meId: string) {
  const d = await db()
  const chat = await d.get('chats', id)
  if (chat) await d.put('chats', { ...chat, meId })
}

export async function saveAnnotation(chatId: string, uid: string, value: { date?: string; time?: string }): Promise<Annotation> {
  const d = await db()
  const old = await d.get('annotations', [chatId, uid])
  const now = new Date().toISOString()
  const a: Annotation = { chatId, uid, ...value, createdAt: old?.createdAt ?? now, updatedAt: now }
  await d.put('annotations', a)
  return a
}
export const removeAnnotation = async (chatId: string, uid: string) => (await db()).delete('annotations', [chatId, uid])
export const clearAnnotations = async (chatId: string) => (await db()).delete('annotations', ofChat(chatId))

export async function deleteChat(id: string) {
  const tx = (await db()).transaction(['chats', 'messages', 'annotations', 'media'], 'readwrite')
  await Promise.all([
    tx.objectStore('chats').delete(id), tx.objectStore('messages').delete(ofChat(id)),
    tx.objectStore('annotations').delete(ofChat(id)), tx.objectStore('media').delete(ofChat(id)), tx.done,
  ])
}

/** Links picked files to the paths a chat refers to, by relative path or by unique file name. */
export async function attachMedia(chatId: string, messages: Message[], files: File[]): Promise<string[]> {
  const byName = new Map<string, string[]>()
  for (const m of messages)
    for (const p of [m.media?.path, m.media?.thumb])
      if (p) {
        const n = p.split('/').pop()!
        const list = byName.get(n) ?? []
        if (!list.includes(p)) byName.set(n, [...list, p])
      }
  const added: string[] = []
  const d = await db()
  for (const f of files) {
    const candidates = byName.get(f.name) ?? []
    const path = candidates.length === 1 ? candidates[0] : candidates.find((p) => f.webkitRelativePath.endsWith(`/${p}`))
    if (!path) continue
    await d.put('media', { chatId, path, blob: new Blob([await f.arrayBuffer()], { type: f.type }) })
    added.push(path)
  }
  return added
}
export const getMedia = async (chatId: string, path: string) => (await (await db()).get('media', [chatId, path]))?.blob

export const getSetting = async <T,>(k: string) => (await (await db()).get('settings', k)) as T | undefined
export async function setSetting(k: string, v: unknown) {
  const d = await db()
  if (v === undefined) await d.delete('settings', k)
  else await d.put('settings', v, k)
}

export function explain(e: unknown): string {
  const name = (e as Error)?.name
  if (name === 'QuotaExceededError') return 'There isn’t enough storage on this device. Nothing was saved.'
  if (name === 'InvalidStateError' || name === 'SecurityError') return 'Storage isn’t available. Turn off Private Browsing and try again.'
  return (e as Error)?.message || 'Something went wrong. Nothing was changed.'
}
