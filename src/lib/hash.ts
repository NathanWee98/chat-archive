export async function sha256(text: string): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null // only available on https and localhost
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
