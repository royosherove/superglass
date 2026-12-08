/** Pure number helpers for Slider and NumberField. */

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/** Number of decimal places in a step such as 0.05 (→ 2) or 1 (→ 0). */
export function decimalsOf(step: number): number {
  if (!Number.isFinite(step) || Number.isInteger(step)) return 0
  const text = String(step)
  const exp = /e-(\d+)$/.exec(text)
  if (exp) return Number(exp[1])
  return text.includes('.') ? text.split('.')[1].length : 0
}

/** Rounds away binary floating-point noise: 0.1 + 0.2 → 0.3 at precision 2. */
export function roundTo(value: number, precision: number): number {
  const f = 10 ** Math.max(0, Math.min(precision, 10))
  return Math.round(value * f) / f
}

/** Clamps to [min, max] and snaps to the step grid that starts at `min`. */
export function snapToStep(value: number, min: number, max: number, step: number): number {
  if (!(step > 0)) return clamp(value, min, max)
  const snapped = min + Math.round((clamp(value, min, max) - min) / step) * step
  return clamp(roundTo(snapped, decimalsOf(step) + 2), min, max)
}

/** Shortest text for a number at the given precision: 12, 12.5, 0.25 (never 12.00). */
export function formatNumber(value: number, precision: number): string {
  return String(roundTo(value, precision))
}

/**
 * Reads what a person typed into a number field. Accepts a decimal comma, a trailing unit ("120px", "45°", "80%")
 * and simple arithmetic ("160/2", "80+12", "(40+8)*2"); spaces are ignored ("1 920"). Returns null for anything else.
 */
export function parseNumber(input: string): number | null {
  const src = input
    .trim()
    .replace(/,/g, '.')
    .replace(/\s*[a-z°%×]+$/i, '')
    .replace(/\s+/g, '')
  if (!src) return null

  let i = 0
  const peek = () => src[i]

  const number = (): number | null => {
    const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i))
    if (!m) return null
    i += m[0].length
    return Number(m[0])
  }
  const factor = (): number | null => {
    const c = peek()
    if (c === '-' || c === '+') {
      i++
      const v = factor()
      return v === null ? null : c === '-' ? -v : v
    }
    if (c === '(') {
      i++
      const v = expression()
      if (v === null || peek() !== ')') return null
      i++
      return v
    }
    return number()
  }
  const term = (): number | null => {
    let left = factor()
    while (left !== null && (peek() === '*' || peek() === '/')) {
      const op = src[i++]
      const right = factor()
      if (right === null) return null
      left = op === '*' ? left * right : left / right
    }
    return left
  }
  const expression = (): number | null => {
    let left = term()
    while (left !== null && (peek() === '+' || peek() === '-')) {
      const op = src[i++]
      const right = term()
      if (right === null) return null
      left = op === '+' ? left + right : left - right
    }
    return left
  }

  const value = expression()
  if (value === null || i !== src.length || !Number.isFinite(value)) return null
  return value
}
