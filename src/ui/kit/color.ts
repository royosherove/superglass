/** Pure colour helpers for Swatch and ColorField (the kit does not depend on the document model). */

/** `#rgb` / `#rrggbb` (the `#` is optional) → lower-case `#rrggbb`. Null for anything else. */
export function normalizeHex(input: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim())
  if (!m) return null
  let h = m[1].toLowerCase()
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
  return `#${h}`
}

/** True when near-black ink reads better than near-white on this colour. Unknown colours count as dark. */
export function isLightColor(color: string): boolean {
  const hex = normalizeHex(color)
  if (!hex) return false
  const channel = (offset: number) => {
    const s = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5) > 0.36
}

/** True when both are the same hex colour, ignoring case and `#rgb` shorthand. */
export function sameColor(a: string, b: string): boolean {
  const x = normalizeHex(a)
  return x !== null && x === normalizeHex(b)
}
