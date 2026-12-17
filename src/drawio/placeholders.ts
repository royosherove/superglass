import { cutTo } from '../model/line'
import type { Read } from './read'

/** A placeholder of a label as draw.io reads one: a name between two percent signs, or a date in a format of its own. */
const PLACEHOLDER = /%(date\{[^%]*\}|[^%^{} "'=;]+)%/g

/** The two names that would say the label itself: draw.io replaces neither. */
const ITSELF: ReadonlySet<string> = new Set(['label', 'tooltip'])

/**
 * The names that draw.io fills in by itself where no value has them, with the forms that some may end in (a unit,
 * a count of pages more or less, a format). None is filled in here: a date would make a file another diagram at
 * every opening, and the others are not known where a label is read.
 */
const FILLED_IN_BY_DRAWIO =
  /^(?:id|time|timestamp|page|filename|version|creatorName|lastModifiedBy|(?:width|height|length)(?::[a-z]+)?|date(?:\{.*\})?|(?:pagenumber|pagecount)(?:[+-]\d+)?|lastModifiedTime(?::.*)?)$/

/** Whether a label holds a placeholder, found or not. */
export const holdsAPlaceholder = (label: string): boolean => label.search(PLACEHOLDER) !== -1

/**
 * A label with the value of each placeholder in its place, as draw.io shows it: `%%name%` is `%name%`, and a
 * placeholder that finds no value stays as written. One walk: what a value holds is never looked at as a
 * placeholder. The label is cut to `most` characters, and no value is asked for after the cut. `whole` is false
 * where it was cut, where a value was not whole, and where a placeholder found no value: one that draw.io fills in
 * by itself is then left out.
 */
export function withValues(label: string, valueOf: (name: string) => Read | null, most: number): Read {
  let text = ''
  let whole = true
  let from = 0
  for (const match of label.matchAll(PLACEHOLDER)) {
    const [written, name] = match
    if (ITSELF.has(name)) continue
    let stands = written
    if (match.index > from && label[match.index - 1] === '%') stands = written.slice(1)
    else {
      const value = valueOf(name)
      if (value) stands = value.text
      else if (FILLED_IN_BY_DRAWIO.test(name)) stands = ''
      whole &&= value !== null && value.whole
    }
    text += label.slice(from, match.index) + stands
    from = match.index + written.length
    if (text.length > most) break
  }
  if (text.length <= most) text += label.slice(from)
  return text.length > most ? { text: cutTo(text, most), whole: false } : { text, whole }
}
