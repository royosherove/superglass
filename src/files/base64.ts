/** Bytes as the text a document keeps them in (a base64 `data:` URL), and back. Runs in a browser and in Node alike. */

import type { FileType } from './kinds'

const PAYLOAD = /[A-Za-z0-9+/]*={0,2}/y
const HEADER = /^data:[a-z0-9.+/-]{1,80};base64,/i

/** As many bytes at a time as `String.fromCharCode` takes safely as arguments. */
const CHUNK = 0x8000

/** The base64 text of a `data:` URL, or null where the value is none or holds anything but base64. */
export function payloadOf(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const header = HEADER.exec(value.slice(0, 120))
  if (!header) return null
  // Sticky, so megabytes are scanned in place rather than copied out first.
  PAYLOAD.lastIndex = header[0].length
  const whole = PAYLOAD.test(value) && PAYLOAD.lastIndex === value.length
  const payload = value.slice(header[0].length)
  return whole && payload.length % 4 === 0 ? payload : null
}

/** How many bytes a base64 text holds, without reading them. */
export function bytesIn(payload: string): number {
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0
  return (payload.length / 4) * 3 - padding
}

export function bytesOfPayload(payload: string): Uint8Array {
  const binary = atob(payload)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** The bytes as a `data:` URL of the given type. */
export function dataUrl(type: FileType, bytes: Uint8Array): string {
  let binary = ''
  for (let from = 0; from < bytes.length; from += CHUNK) binary += String.fromCharCode(...bytes.subarray(from, from + CHUNK))
  return `data:${type};base64,${btoa(binary)}`
}
