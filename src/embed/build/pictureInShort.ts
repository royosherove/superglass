/**
 * The pictures of the packs in fewer letters: a picture of builtin/ as the build of the viewer loads it. Every
 * number, colour and mark that the reader of artwork (../../art/parse.ts) takes from the short text is the one that
 * it takes from the file, so the picture is drawn the same. What goes is what that reader takes for granted (the
 * round ends and corners of a line, a line of one unit, the address of the format), the line breaks between the
 * elements, the second half of a colour that says each digit twice, and the letters of a path that only separate.
 *
 * No number is worked out anew: a number loses the zeros that say nothing, and no more.
 *
 * Pure: a text in, a text out. A path that it cannot read number by number stays as it is.
 */

/** What the reader of artwork reads where an element says nothing: src/art/parse.ts lays the same values. */
const TAKEN_FOR_GRANTED = / (?:xmlns="http:\/\/www\.w3\.org\/2000\/svg"|stroke-linecap="round"|stroke-linejoin="round"|stroke-width="1"|fill-rule="nonzero")/g

/** How many numbers each command of a path takes. */
const TAKES: Readonly<Record<string, number>> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }
const COMMAND = /([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/gi
/** A command with its numbers, each apart from the next by a space, a comma or its own sign. */
const NUMBER = /[+-]?(?:\d+(?:\.\d*)?|\.\d+)/g
const ONLY_NUMBERS = /^[\s,]*(?:[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[\s,]+|(?=[+-])|$))*$/

/** A number without the zeros and the sign that say nothing: "0.50" is ".5", "7.0" is "7". */
function shortNumber(number: string): string {
  const [, minus, whole, part] = /^(?:\+|(-))?0*(\d*)(?:\.(\d*?)0*)?$/.exec(number) ?? []
  const short = `${whole ?? ''}${part ? `.${part}` : ''}` || '0'
  return minus && short !== '0' ? `-${short}` : short
}

/** The numbers one after the other, with a space only where two would be read as one. */
function sideBySide(numbers: readonly string[]): string {
  let text = ''
  numbers.forEach((number, i) => {
    const apart = i > 0 && number[0] !== '-' && !(number[0] === '.' && numbers[i - 1].includes('.'))
    text += apart ? ` ${number}` : number
  })
  return text
}

interface Step {
  letter: string
  numbers: readonly string[]
}

/** The steps of a path, one for each time that a command is done; nothing for a path that is not written plainly. */
function stepsOf(path: string): Step[] | null {
  if (!/^\s*M/i.test(path)) return null
  const steps: Step[] = []
  for (const [, letter, rest] of path.matchAll(COMMAND)) {
    if (!ONLY_NUMBERS.test(rest)) return null
    const numbers = (rest.match(NUMBER) ?? []).map(shortNumber)
    const takes = TAKES[letter.toLowerCase()]
    if (takes === 0 ? numbers.length > 0 : numbers.length === 0 || numbers.length % takes !== 0) return null
    if (takes === 0) steps.push({ letter, numbers })
    // The pairs after the first of an "M" are lines.
    for (let at = 0; at < numbers.length; at += takes) steps.push({ letter: at > 0 && /m/i.test(letter) ? (letter === 'M' ? 'L' : 'l') : letter, numbers: numbers.slice(at, at + takes) })
  }
  return steps
}

/** A line that goes straight across or straight up, said by the one number that changes. `x` and `y` are where it starts, where the path says so. */
function straight({ letter, numbers }: Step, x: string | null, y: string | null): Step {
  if (letter === 'l' && numbers[1] === '0') return { letter: 'h', numbers: [numbers[0]] }
  if (letter === 'l' && numbers[0] === '0') return { letter: 'v', numbers: [numbers[1]] }
  if (letter === 'L' && numbers[1] === y) return { letter: 'H', numbers: [numbers[0]] }
  if (letter === 'L' && numbers[0] === x) return { letter: 'V', numbers: [numbers[1]] }
  return { letter, numbers }
}

/** The same path in fewer letters. */
export function pathInShort(path: string): string {
  const steps = stepsOf(path)
  if (steps === null) return path
  let text = ''
  let before = ''
  // Where the pen stands and where its line began, as the path wrote them; null after a step that says only how far it goes.
  let at: readonly [x: string | null, y: string | null] = [null, null]
  let began = at
  for (const step of steps) {
    const { letter, numbers } = straight(step, ...at)
    const goesOn = letter === before && !/[mz]/i.test(letter)
    const said = sideBySide(numbers)
    const last = numbers.at(-1) ?? ''
    const touches = goesOn && said[0] !== '-' && !(said[0] === '.' && endsWithAPart(text))
    text += goesOn ? `${touches ? ' ' : ''}${said}` : `${letter}${said}`
    before = letter
    if (letter === 'H') at = [last, at[1]]
    else if (letter === 'V') at = [at[0], last]
    else if (/z/i.test(letter)) at = began
    else at = letter === letter.toUpperCase() ? [numbers.at(-2) ?? null, last] : [null, null]
    if (/m/i.test(letter)) began = at
  }
  return text
}

/** Whether the last number of a text has a point in it, so that a next one may begin with its own. */
const endsWithAPart = (text: string): boolean => /\.\d*$/.test(text)

/** The text of a picture of a pack in fewer letters. */
export const pictureInShort = (picture: string): string =>
  picture
    .trim()
    .replace(/>\s+</g, '><')
    .replace(TAKEN_FOR_GRANTED, '')
    .replace(/="#([\da-f])\1([\da-f])\2([\da-f])\3"/gi, '="#$1$2$3"')
    .replace(/ d="([^"]*)"/g, (_, path: string) => ` d="${pathInShort(path)}"`)
