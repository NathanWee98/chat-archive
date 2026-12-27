import { describe, expect, it } from 'vitest'
import { buildArchive } from './archive'
import { formatDay, isDate, isIso, isTime } from './datetime'
import { hashRecords } from './db'
import { parseFile, toMessage } from './telegram'
import { buildTimeline, displayIso, movedDays, normalise, toSections } from './timeline'
import type { Annotation, ChatRecord } from './types'

const msg = (id: number, date: string, from = 'user2', text: unknown = `m${id}`) => ({ id, type: 'message', date, from, from_id: from, text })
const chat = (messages: unknown[], extra = {}) => JSON.stringify({ name: 'Ana', type: 'personal_chat', id: 2, messages, ...extra })
const ann = (uid: string, a: Partial<Annotation>): [string, Annotation] => [uid, { chatId: 'tg2', uid, createdAt: 'x', updatedAt: 'x', ...a }]

describe('import', () => {
  it('detects which side is me and keeps records verbatim', () => {
    const src = [msg(1, '2024-01-01T10:00:00'), msg(2, '2024-01-01T10:01:00', 'user9')]
    const [c] = parseFile(chat(src))
    expect(c.meId).toBe('user9')
    expect(c.messages.map((m) => m.raw)).toEqual(src)
  })
  it('sets bad records aside instead of losing them', () => {
    const [c] = parseFile(chat([msg(1, '2024-02-30T10:00:00'), 'junk', { type: 'message', date: '2024-01-01T10:00:00' }, msg(4, '2024-01-01T10:00:00')]))
    expect(c.messages).toHaveLength(1)
    expect(c.skipped.map((s) => s.index)).toEqual([0, 1, 2])
  })
  it('keeps both records when an id repeats', () => {
    const [c] = parseFile(chat([msg(1, '2024-01-01T10:00:00'), msg(1, '2024-01-01T10:00:01')]))
    expect(c.messages.map((m) => m.uid)).toEqual(['1', '1#2'])
  })
  it('reads full account exports', () => {
    const c = parseFile(JSON.stringify({ personal_information: { user_id: 9 }, chats: { list: [JSON.parse(chat([msg(1, '2024-01-01T10:00:00')])), { name: 'Empty', id: 5, messages: [] }] } }))
    expect(c).toHaveLength(1)
    expect(c[0].meId).toBe('user9')
  })
  it.each([['', 'empty'], ['<!DOCTYPE html>', 'HTML'], ['{"a":', 'valid JSON'], ['[]', 'isn’t a Telegram'], ['{}', 'No messages']])('explains bad file %j', (t, m) => {
    expect(() => parseFile(t)).toThrow(m)
  })
  it('handles rich text, omitted media, polls and services', () => {
    const [c] = parseFile(chat([
      { ...msg(1, '2024-01-01T10:00:00'), text: ['hi ', { type: 'bold', text: 'you' }] },
      { ...msg(2, '2024-01-01T10:00:00'), text: '', photo: '(File not included. Change data exporting settings to download.)' },
      { id: 3, type: 'service', date: '2024-01-01T10:00:00', actor: 'Ana', action: 'pin_message', text: '' },
    ]))
    const [a, b, s] = c.messages.map(toMessage)
    expect(a.text).toBe('hi you')
    expect(b.media).toMatchObject({ kind: 'photo', path: null })
    expect(s.service).toBe('Ana pinned a message')
  })
})

describe('timeline', () => {
  const messages = parseFile(chat([msg(1, '2024-01-01T10:00:30'), msg(2, '2024-01-01T10:05:00'), msg(3, '2024-01-02T09:00:00')]))[0].messages.map(toMessage)
  it('overlays each half independently', () => {
    expect(displayIso('2024-01-01T10:00:30', { date: '2023-05-05' })).toBe('2023-05-05T10:00:30')
    expect(displayIso('2024-01-01T10:00:30', { time: '08:15' })).toBe('2024-01-01T08:15:00')
    expect(normalise('2024-01-01T10:00:30', '2024-01-01', '10:00')).toBeUndefined()
  })
  it('re-sorts, re-sections and flags separators that only exist locally', () => {
    const t = buildTimeline(messages, new Map([ann('1', { date: '2024-03-01' })]))
    expect(t.map((i) => i.msg.uid)).toEqual(['2', '3', '1'])
    expect(t[2]).toMatchObject({ local: true, msg: { iso: '2024-01-01T10:00:30' } })
    const s = toSections(t, movedDays(t))
    expect(s.map((x) => [x.day, x.allMoved])).toEqual([['2024-01-01', false], ['2024-01-02', false], ['2024-03-01', true]])
  })
  it('groups neighbours within a day', () => {
    const t = buildTimeline(messages, new Map())
    expect(toSections(t, new Set())[0].rows.map((r) => [r.first, r.last])).toEqual([[true, false], [false, true]])
  })
})

describe('archive', () => {
  it('round-trips originals and annotations separately', async () => {
    const [c] = parseFile(chat([msg(1, '2024-01-01T10:00:00'), msg(2, '2024-01-01T10:01:00', 'user9')]))
    const messages = c.messages.map(toMessage)
    const rec = { ...c, sha256: await hashRecords(messages) } as unknown as ChatRecord
    const { file, intact } = await buildArchive(rec, messages, new Map([ann('1', { date: '2020-02-29', time: '23:59' })]))
    expect(intact).toBe(true)
    const [back] = parseFile(await file.text())
    expect(back.messages).toEqual(c.messages)
    expect(back.annotations).toMatchObject([{ uid: '1', date: '2020-02-29', time: '23:59' }])
    expect(back.expectedSha256).toBe(await hashRecords(back.messages.map(toMessage)))
  })
  it('rejects invalid annotations', () => {
    const [c] = parseFile(JSON.stringify({ format: 'offline-chat-archive', version: 1, originalExport: JSON.parse(chat([msg(1, '2024-01-01T10:00:00')])), localAnnotations: [{ messageUid: '1', displayDate: '2024-13-01' }, { messageUid: '99', displayTime: '10:00' }] }))
    expect(c.annotations).toHaveLength(0)
    expect(c.droppedAnnotations).toBe(2)
  })
})

it('validates dates', () => {
  expect([isDate('2024-02-29'), isDate('2023-02-29'), isTime('24:00'), isIso('2024-01-01T00:00:60')]).toEqual([true, false, false, false])
  expect(formatDay('2024-03-01', 2024)).not.toContain('2024')
})
