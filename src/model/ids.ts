const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

/**
 * Short random id with a readable prefix, e.g. `n_k3x9q2ab`.
 * Ids always start with a letter so they are never integer-like object keys
 * (which keeps `Record<ID, …>` insertion order stable through JSON round trips).
 */
export function newId(prefix: 'n' | 'e' | 'l' | 'd' | 'v' | string): string {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  let out = ''
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length]
  return `${prefix}_${out}`
}
