import { showLines } from '../api/fields'

/** Every code point there is, each as a text of its own; a half of a pair stands alone. */
export function everyCodePoint(): string[] {
  return Array.from({ length: 0x110000 }, (_, point) => String.fromCodePoint(point))
}

/**
 * The marks that a message writes out: what a terminal obeys and what no person sees. Found by asking the rule
 * itself (`showLines`) of every code point, so that a case walks the marks there are and keeps no list of them.
 */
export function marksWrittenOut(): string[] {
  return everyCodePoint().filter((mark) => showLines(mark) !== mark)
}
