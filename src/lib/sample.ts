/** A fictional conversation in Telegram's export format, for trying the app without your own data. */
export function sampleExport(): string {
  const A = 'Maya Lindqvist', B = 'You'
  const lines: [string, 0 | 1, unknown, object?][] = [
    ['2024-03-14T18:02:11', 1, 'Hey! Did the ferry tickets go through?'],
    ['2024-03-14T18:04:40', 0, 'Yes, all four of us 🎉'],
    ['2024-03-14T18:04:58', 0, 'We leave from the north pier at 07:40, so please don’t be late this time'],
    ['2024-03-14T18:06:20', 1, ['I was late ', { type: 'italic', text: 'once' }, '. In 2019.'], { reply_to_message_id: 3 }],
    ['2024-03-14T18:06:52', 0, 'Twice 😌', { reactions: [{ type: 'emoji', count: 1, emoji: '😂' }] }],
    ['2024-03-15T07:21:05', 0, '', { photo: 'photos/photo_1@15-03-2024_07-21-05.jpg', width: 1280, height: 853 }],
    ['2024-03-15T07:21:30', 0, 'I’m already here. The water is completely flat this morning.'],
    ['2024-03-15T07:22:47', 1, 'Two minutes away'],
    ['2024-03-15T07:22:59', 1, 'Coffee?'],
    ['2024-03-15T07:23:10', 0, 'Oat flat white, thank you', { edited: '2024-03-15T07:23:31' }],
    ['2024-03-15T21:48:12', 0, '', { file: 'voice_messages/audio_1.ogg', media_type: 'voice_message', mime_type: 'audio/ogg', duration_seconds: 14 }],
    ['2024-03-15T21:50:03', 1, ['Got home. Here’s the trail map: ', { type: 'link', text: 'https://example.com/trail' }]],
    ['2024-03-17T10:15:00', 0, 'My legs still hurt 😅'],
    ['2024-03-17T10:16:22', 1, 'Same time next month?'],
    ['2024-03-17T10:16:41', 0, 'Obviously.'],
  ]
  return JSON.stringify({
    name: A, type: 'personal_chat', id: 1002,
    messages: lines.map(([date, me, text, extra], i) => ({
      id: i + 1, type: 'message', date, from: me ? B : A, from_id: me ? 'user1001' : 'user1002', text, ...extra,
    })),
  })
}
