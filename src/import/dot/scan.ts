import { angledEnd, bareEnd, pastBlanks, quotedEnd } from './signs'

export type Sign = '{' | '}' | '[' | ']' | '=' | ';' | ',' | ':' | '+' | '->' | '--'
/** A name or a value, with the way it was written: a quoted keyword is a name, and a string between angle brackets is no plain text. */
export type Id = { is: 'id'; text: string; how: 'bare' | 'quoted' | 'angled' }
/** One part of a DOT text. `broken`: a quote, a comment or an angle bracket that never closes, or a sign that DOT does not know. */
export type Token = Id | { is: 'sign'; sign: Sign } | { is: 'end' } | { is: 'broken' }

const END: Token = { is: 'end' }
const BROKEN: Token = { is: 'broken' }
const signOf = (sign: Sign): Token => ({ is: 'sign', sign })
const ARROW = signOf('->')
const LINE = signOf('--')
const SINGLE: ReadonlyMap<string, Token> = new Map((['{', '}', '[', ']', '=', ';', ',', ':', '+'] as const).map((sign) => [sign, signOf(sign)]))

/** What a quoted string says: `\"` is a quote and a backslash at the end of a line joins the two lines. Every other backslash stays as it is written. */
function unquoted(inner: string): string {
  let out = ''
  let from = 0
  for (let at = inner.indexOf('\\'); at >= 0 && at + 1 < inner.length; at = inner.indexOf('\\', at + 2)) {
    const next = inner[at + 1]
    const lineEnd = next === '\n' ? 1 : next === '\r' ? (inner[at + 2] === '\n' ? 2 : 1) : 0
    if (next !== '"' && lineEnd === 0) continue
    out += inner.slice(from, at)
    from = at + 1 + lineEnd
  }
  return out + inner.slice(from)
}

/** Reads a DOT text part by part from `from`, in one walk to the right. Once a part is broken, every further one is. */
export function scanner(text: string, from: number): { next(): Token; at(): number } {
  let at = from
  const broken = (): Token => {
    at = text.length + 1
    return BROKEN
  }
  const idTo = (end: number, how: Id['how']): Token => {
    if (end < 0) return broken()
    const inner = how === 'bare' ? text.slice(at, end) : text.slice(at + 1, end - 1)
    at = end
    return { is: 'id', how, text: how === 'quoted' && inner.includes('\\') ? unquoted(inner) : inner }
  }
  return {
    at: () => at,
    next() {
      if (at > text.length) return BROKEN
      at = pastBlanks(text, at)
      if (at < 0) return broken()
      if (at >= text.length) return END
      const mark = text[at]
      const single = SINGLE.get(mark)
      if (single) {
        at++
        return single
      }
      if (mark === '-' && (text[at + 1] === '>' || text[at + 1] === '-')) {
        at += 2
        return text[at - 1] === '>' ? ARROW : LINE
      }
      if (mark === '"') return idTo(quotedEnd(text, at), 'quoted')
      if (mark === '<') return idTo(angledEnd(text, at), 'angled')
      const end = bareEnd(text, at)
      return end === at ? broken() : idTo(end, 'bare')
    },
  }
}
