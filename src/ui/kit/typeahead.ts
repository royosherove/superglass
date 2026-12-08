/** Type-ahead for menus and listboxes: type the first letter(s) of an entry to jump to it. */

/**
 * Index of the entry the typed `buffer` points at, or -1.
 * One letter typed repeatedly ("s", "ss", …) cycles through the entries starting with it; several different
 * letters ("st") narrow down, keeping the current entry when it still matches. `labels[i] === null` is skipped
 * (separators, disabled entries).
 */
export function typeaheadMatch(labels: Array<string | null>, buffer: string, current: number): number {
  const query = buffer.toLowerCase()
  if (!query || labels.length === 0) return -1
  const repeated = query.split('').every((c) => c === query[0])
  const needle = repeated ? query[0] : query
  const start = repeated ? current + 1 : Math.max(current, 0)
  for (let n = 0; n < labels.length; n++) {
    const i = (start + n + labels.length) % labels.length
    const label = labels[i]
    if (label !== null && label.toLowerCase().startsWith(needle)) return i
  }
  return -1
}

export interface Typeahead {
  /** Adds a typed character and returns the buffer so far (it resets after a short pause). */
  push: (char: string) => string
  /** True while a word is being typed: Space then belongs to the word ("open an…") instead of choosing the item. */
  pending: () => boolean
  reset: () => void
}

export function createTypeahead(pauseMs = 600): Typeahead {
  let buffer = ''
  let last = 0
  return {
    push(char) {
      const now = Date.now()
      if (now - last > pauseMs) buffer = ''
      last = now
      buffer += char
      return buffer
    },
    pending() {
      return buffer !== '' && Date.now() - last <= pauseMs
    },
    reset() {
      buffer = ''
    },
  }
}

/** True for a key event that types one visible character (so not Enter, arrows, or a ⌘/Ctrl/Alt chord). */
export function isTypingKey(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }): boolean {
  return e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey
}
