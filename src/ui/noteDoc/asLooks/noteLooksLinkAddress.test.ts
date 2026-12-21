import { describe, expect, it } from 'vitest'
import { linkOf } from '../../../model/explanationRead'
import { linked, linkInHand } from './noteDocLinkStep'
import { rangeOf, wornIn } from './noteDocLinkStepTestkit'
import { homesOf, keepsWhatIsRead, sameBlocks, wordsByLine } from './noteDocSteps'
import type { Range } from './noteDocSteps'
import { blocksOfNote, numbersOf, sign, writtenAndRead } from './noteDocStepsTexts'
import { addressTyped, FIELD_HOLDS } from './noteLooksLinkAddress'

/*
 * The text of the field of an address, laid on words of a note as it looks: what lays nothing, and what the
 * words wear where a link is laid, as the one reader reads it back. Hosts are example names alone.
 */

const AT = sign(0x40)
const TAB = sign(0x9)
const BREAK = sign(0xa)
const BACKTICK = sign(0x60)
const BACK = sign(0x5c)
const HOST_OF_TWO_LETTERS = sign(0x5e9, 0x5dc)
const NOTE = blocksOfNote('Read the guide today')
const WORDS = rangeOf(NOTE, 'the guide')

/** The address that the words wear after the text of the field was laid on them; null where nothing was laid. */
function wornAfter(text: string): string | null {
  const address = addressTyped(text)
  const stepped = address === null ? null : linked(NOTE, WORDS, address)
  return stepped?.ok ? (linkInHand(stepped.blocks, WORDS)?.address ?? null) : null
}

const SCHEMES: ReadonlyArray<readonly [scheme: string, rest: string]> = [
  ['javascript', 'void0'],
  ['data', 'text/html,hello'],
  ['vbscript', 'msgbox'],
  ['file', '///srv/notes/a.txt'],
  ['blob', 'https://notes.example/1'],
  ['about', 'blank'],
  ['tel', '5550100'],
  ['ftp', '//files.example/a'],
]
/** Each of those schemes as typed, in capitals, and with a tab and with a line break after its second letter. */
const OTHER_SCHEMES = SCHEMES.flatMap(([scheme, rest]): Array<readonly [string, string]> => [
  [`${scheme}`, `${scheme}:${rest}`],
  [`${scheme}, in capitals`, `${scheme.toUpperCase()}:${rest}`],
  [`${scheme}, a tab inside`, `${scheme.slice(0, 2)}${TAB}${scheme.slice(2)}:${rest}`],
  [`${scheme}, a line break inside`, `${scheme.slice(0, 2)}${BREAK}${scheme.slice(2)}:${rest}`],
])

const LONG = 'https://notes.example/'
const STAY: ReadonlyArray<readonly [name: string, text: string]> = [
  ...OTHER_SCHEMES,
  ['javascript, a colon and digits alone', 'javascript:1'],
  ['data, a colon and digits alone', 'data:1'],
  ['a host with a port and no scheme', 'localhost:8080'],
  ['a host with a port and a path and no scheme', 'notes.example:8080/a'],
  ['the https of the field before https', 'https://https://notes.example/a'],
  ['the https of the field before http', 'https://http://notes.example/a'],
  ['the https of the field before mailto', `https://mailto:desk${AT}notes.example`],
  ['mailto before https', 'mailto:https://notes.example/a'],
  ['https with one slash', 'https:/notes.example/a'],
  ['https with slashes that lean back', `https:${BACK}${BACK}notes.example${BACK}a`],
  ['a host and a path that leans back', `notes.example${BACK}a`],
  ['two slashes alone', '//'],
  ['two slashes and a host', '//notes.example/a'],
  ['the letter of a drive', 'C:/srv/notes/a.txt'],
  ['the letter of a drive, leaning back', `C:${BACK}srv${BACK}a.txt`],
  ['a name and a password before the host', `https://dana:secret${AT}notes.example/`],
  ['a name before the host', `https://dana${AT}notes.example/`],
  ['a name and a password and no scheme', `dana:secret${AT}notes.example`],
  ['a mailbox with no scheme', `desk${AT}notes.example`],
  ['no host', 'https://'],
  ['a host with a colon and no port', 'https://notes.example:/a'],
  ['no host and a query', 'http://?q=1'],
  ['a host that begins with a hyphen', '-notes.example'],
  ['a blank inside', 'https://notes.example/a b'],
  ['a line break inside', `https://notes.example/a${BREAK}b`],
  ['a no-break space inside', `https://notes.example/a${sign(0xa0)}b`],
  ['a no-break space in a host with no scheme', `notes${sign(0xa0)}.example`],
  ['a sign that turns the reading inside', `https://notes.example/a${sign(0x202e)}b`],
  ['a blank of no width inside', `https://notes.example/a${sign(0x200b)}b`],
  ['a byte order mark inside', `https://notes.example/a${sign(0xfeff)}b`],
  ['2,049 characters', LONG + 'a'.repeat(2_049 - LONG.length)],
  ['2,048 characters that the rule spells longer', `${LONG}"${'a'.repeat(2_047 - LONG.length)}`],
  ['2,040 characters with round brackets, written past the bound', `${LONG}${'('.repeat(10)}${'a'.repeat(2_030 - LONG.length)}`],
  ['a mailto with a second mailbox', `mailto:desk${AT}notes.example,dana${AT}notes.example`],
  ['a mailto with an escaped comma', `mailto:desk${AT}notes.example%2Cdana${AT}notes.example`],
  ['a text of a million characters', LONG + 'a'.repeat(1_000_000)],
  ['a field that is full: the text may have been cut', `${LONG}a${' '.repeat(FIELD_HOLDS - LONG.length - 1)}`],
  ['nothing', ''],
  ['blanks alone', '   '],
]

const LAID: ReadonlyArray<readonly [name: string, text: string, worn: string]> = [
  ['a web address', 'https://notes.example/a', 'https://notes.example/a'],
  ['http', 'http://notes.example', 'http://notes.example/'],
  ['a scheme and a host in capitals', 'HTTPS://NOTES.EXAMPLE/Guide', 'https://notes.example/Guide'],
  ['a port', 'https://notes.example:8443/a', 'https://notes.example:8443/a'],
  ['a host with a port, typed with its scheme', 'http://localhost:8080/a', 'http://localhost:8080/a'],
  ['a path with round brackets', 'https://notes.example/a(b)c', 'https://notes.example/a%28b%29c'],
  ['a path with a star', 'https://notes.example/a*b', 'https://notes.example/a*b'],
  ['a path with a backtick', `https://notes.example/a${BACKTICK}b`, 'https://notes.example/a%60b'],
  ['a path with square brackets', 'https://notes.example/a[b]c', 'https://notes.example/a[b]c'],
  ['a path with a quote and angle brackets', `https://notes.example/a"b${sign(0x3c)}c${sign(0x3e)}d`, 'https://notes.example/a%22b%3Cc%3Ed'],
  ['a path with an underscore', 'https://notes.example/a_b_c', 'https://notes.example/a_b_c'],
  ['a query and a fragment', 'https://notes.example/a?q=1&r=2#part', 'https://notes.example/a?q=1&r=2#part'],
  ['an escape', 'https://notes.example/a%20b', 'https://notes.example/a%20b'],
  ['a host in another script, worn in its xn form', `https://${HOST_OF_TWO_LETTERS}.example/a`, 'https://xn--hebz.example/a'],
  ['a host with no scheme', 'notes.example', 'https://notes.example/'],
  ['a host of one word with no scheme', 'localhost', 'https://localhost/'],
  ['a host with no scheme, in capitals, and a path', 'WWW.Notes.Example/Guide', 'https://www.notes.example/Guide'],
  ['a host with no scheme and a query', 'notes.example?q=1', 'https://notes.example/?q=1'],
  ['a host with no scheme and a fragment', 'notes.example#part', 'https://notes.example/#part'],
  ['a host in another script with no scheme', `${HOST_OF_TWO_LETTERS}.example/a`, 'https://xn--hebz.example/a'],
  ['a host of digits with no scheme', '192.0.2.7/a', 'https://192.0.2.7/a'],
  ['three slashes after the scheme: the rule takes the word after them for the host', 'https:///a', 'https://a/'],
  ['a mailto', `mailto:desk${AT}notes.example`, `mailto:desk${AT}notes.example`],
  ['a mailto with a query, worn as its one mailbox as the rule answers it', `mailto:desk${AT}notes.example?subject=hello`, `mailto:desk${AT}notes.example`],
  ['blanks and line breaks at the two ends', `  ${BREAK} https://notes.example/a ${sign(0xd)}${BREAK}`, 'https://notes.example/a'],
  ['an address of 2,048 characters', LONG + 'a'.repeat(2_048 - LONG.length), LONG + 'a'.repeat(2_048 - LONG.length)],
]

describe('the text of the field of an address', () => {
  it('holds forty texts and more that lay nothing, and twenty and more that are laid', () => {
    expect(STAY.length).toBeGreaterThanOrEqual(40)
    expect(LAID.length).toBeGreaterThanOrEqual(20)
  })

  it.each(STAY)('lays nothing: %s', (_name, text) => {
    expect(wornAfter(text)).toBeNull()
  })

  it.each(LAID)('is laid, and the words wear it as it is read back: %s', (_name, text, worn) => {
    expect(wornAfter(text)).toBe(worn)
    expect(linkOf(worn)?.href).toBe(worn)
  })

  it('is refused by one look at its length where it is longer than the field holds', () => {
    const asked: string[] = []
    const long = new Proxy(new String(LONG + 'a'.repeat(FIELD_HOLDS)), { get: (text, name) => (asked.push(String(name)), Reflect.get(text, name) as unknown) })
    expect(addressTyped(long as unknown as string)).toBeNull()
    expect(asked).toEqual(['length'])
  })
})

/* Pieces of which a seeded address and a seeded line are made: the signs that the marks and the rule read among them. */
const HEADS = ['https://', 'http://', 'mailto:', '', 'HTTPS://', 'javascript:', 'https:/', '//', 'data:', `https://dana${AT}`, 'https://https://']
const HOSTS = ['notes.example', 'guide.example:8443', 'localhost', `${HOST_OF_TWO_LETTERS}.example`, `desk${AT}notes.example`, 'a b.example', '', 'NOTES.Example']
const TAILS = ['', '/a', '/a(b)c', '/a*b*c', `/a${BACKTICK}b`, '/a[b]c', '/a]b', '?q=1#part', '/a b', `/a${sign(0x200b)}b`, '/a_b', `/${BACK}a`, '/a)b(', '/**a**', ' ']
const WORDS_OF_LINES = ['Ask', 'the', 'night', 'shift', '*desk*', '**now**', `${BACKTICK}npm${BACKTICK}`, '[a]', 'b]c', '(guide)', `[it](https://desk.example/)`, 'a*b', '2*3', 'x_y', '-', '#']

describe('2,000 seeded addresses over seeded lines and ranges', () => {
  it('lay a link that reads back as one address on the same words, or leave the note as it was', () => {
    const next = numbersOf(2_360)
    const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)]
    let [laid, refused, tried] = [0, 0, 0]
    while (tried < 2_000) {
      const markdown = Array.from({ length: 1 + Math.floor(next() * 3) }, () => `${pick(['', '- ', '# '])}${Array.from({ length: 2 + Math.floor(next() * 5) }, () => pick(WORDS_OF_LINES)).join(' ')}`).join('\n\n')
      const note = blocksOfNote(markdown)
      // The look is typed into only where a note is read back as itself.
      if (!keepsWhatIsRead(note)) continue
      tried += 1
      const lines = wordsByLine(note)
      const homes = homesOf(note)
      const place = () => {
        const line = Math.floor(next() * lines.length)
        return { ...homes[line], offset: Math.floor(next() * ((lines[line]?.length ?? 0) + 1)) }
      }
      const range: Range = { from: place(), to: place() }
      const text = pick(HEADS) + pick(HOSTS) + pick(TAILS)
      const before = JSON.stringify(note)
      const address = addressTyped(text)
      const stepped = address === null ? null : linked(note, range, address)
      expect(JSON.stringify(note), text).toBe(before)
      if (!stepped?.ok) {
        refused += 1
        continue
      }
      laid += 1
      const worn = linkInHand(stepped.blocks, range)?.address
      expect(worn === undefined ? undefined : linkOf(worn)?.href, `${text} on ${markdown}`).toBe(worn ?? 'one address')
      expect(sameBlocks(writtenAndRead(stepped.blocks), stepped.blocks), text).toBe(true)
      expect(wordsByLine(stepped.blocks), text).toEqual(lines)
      expect(wornIn(stepped.blocks, false), text).toEqual(wornIn(note, false))
      // Outside the range no word changed its address.
      const lineOf = (of: { block: number; item: number }) => homes.findIndex((home) => home.block === of.block && home.item === of.item)
      const [first, last] = [range.from, range.to].map((end) => ({ line: lineOf(end), offset: end.offset })).sort((one, other) => one.line - other.line || one.offset - other.offset)
      const [was, is] = [wornIn(note), wornIn(stepped.blocks)]
      is.forEach((line, at) =>
        line.forEach((one, i) => {
          const inside = (at > first.line || (at === first.line && i >= first.offset)) && (at < last.line || (at === last.line && i < last.offset))
          if (!inside) expect(one, `${at}:${i} of ${markdown} for ${text}`).toBe(was[at][i])
        }),
      )
    }
    expect(laid).toBeGreaterThan(150)
    expect(refused).toBeGreaterThan(150)
  })
})
