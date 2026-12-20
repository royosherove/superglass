import { describe, expect, it } from 'vitest'
import { addressWord, LINE_PLACE, placesLaid, scriptWord } from '../../api/connect'
import type { LinePlace } from '../../api/connect'
import { LONGEST_LINE } from '../../api/lineWord'
import { docOf } from '../testkit'
import { EVENT_FILE, feedCommand, feedExample } from './feedText'

/**
 * How long the command of Live events is: no line that the panel lays is longer than `LONGEST_LINE` in bytes of
 * UTF-8, whatever the names of the shapes, the path of the installation, the address and the id of the diagram
 * are. Where no line fits, none is laid.
 */

const mark = (...points: number[]): string => String.fromCodePoint(...points)
const BACKSLASH = mark(0x5c)
const SINGLE = mark(0x27)

/** A made-up part of a name that a shell would read as a command where it stood bare. */
const FORM = `${mark(0x24)}(touch RAN)`

const bytes = (text: string): number => new TextEncoder().encode(text).length

const FACTS = { address: 'http://127.0.0.1:4317', command: { script: '/opt/superglass/cli/bin.js', built: true } }
const ID = 'ticket-line'
const PRINTS = `printf '%s${BACKSLASH}n' `
const REACHES = ` live ${ID} --server ${FACTS.address}`
const BY_IDS = `${PRINTS}'{ "from": "a", "to": "b" }' | node "${FACTS.command.script}"${REACHES}`
const READS_THE_FILE = ` --events ${EVENT_FILE}`

const scriptIn = (folder: string): typeof FACTS => ({ ...FACTS, command: { script: `/opt/${folder}/cli/bin.js`, built: true } })

/** The example of a drawing whose first shape bears the name, between the shapes `a` and `b`. */
const eventOf = (label: string) => feedExample(docOf([{ id: 'a', label }, { id: 'b', label: 'Orders' }], [{ id: 'e', source: 'a', target: 'b' }]))

/** What the panel has in the room of a line that it does not offer: no place, and the button that saves the message. */
const NO_LINE = { places: [], fromFile: true }

function lineOf(label: string, facts = FACTS): string {
  const { line } = feedCommand(eventOf(label), facts, ID)
  if (line === undefined) throw new Error('No line is offered.')
  return line
}

/** A name of plain letters with which the line by names is `over` bytes longer than the bound. */
const nameOver = (over: number, facts = FACTS): string => 'L'.repeat(LONGEST_LINE - (bytes(lineOf('L', facts)) - 1) + over)

/** A mark that nobody sees, of no width. */
const NO_WIDTH = mark(0x200b)

/** The marks that a shell of Unix or a terminal of Windows reads between double quotes. */
const READ_BETWEEN_QUOTES = new Set([0x22, 0x24, 0x60, 0x5c, 0x21, 0x25, 0x5e, 0x26, 0x7c, 0x3c, 0x3e].map((point) => mark(point)))

const asHex = (one: string): string => [...new TextEncoder().encode(one)].map((byte) => `${BACKSLASH}x${byte.toString(16).padStart(2, '0')}`).join('')

/** A word as a person would type it who writes every mark out: between quotes, a backslash before each mark that is read there, a control and a mark of no width or of direction by its bytes. */
const typedOut = (word: string): string => `${mark(0x24)}"${[...word].map((one) => (/[\p{C}\p{Zl}\p{Zp}]/u.test(one) ? asHex(one) : READ_BETWEEN_QUOTES.has(one) ? `${BACKSLASH}${one}` : one)).join('')}"`

/** The line as it is run: the true word typed out in each place that it was laid with. */
function asTyped(line: string, places: readonly LinePlace[], facts: typeof FACTS): string {
  const truly = { script: facts.command.script, address: facts.address, entry: '' }
  return places.reduce((typed, place) => typed.replace(LINE_PLACE[place].word, () => typedOut(truly[place])), line)
}

describe('the length of the command of Live events', () => {
  it('carries the names where the line is 1,000 bytes, and the ids where it is one more', () => {
    const fits = nameOver(0)
    expect(bytes(lineOf(fits))).toBe(LONGEST_LINE)
    expect(lineOf(fits)).toContain(`"from": "${fits}"`)
    expect(lineOf(nameOver(1))).toBe(BY_IDS)
    expect(lineOf(nameOver(23))).toBe(BY_IDS)
  })

  it('carries the ids for a long name whose JSON is a word that a line takes', () => {
    const plain = `${FORM}${'a'.repeat(4034 - FORM.length)}`
    const escaped = `${mark(0x4e2d).repeat(100)}${FORM}${'a'.repeat(682 - 100 - FORM.length)}`
    for (const label of [plain, escaped]) {
      expect(JSON.stringify(label).length, 'a word within the longest').toBeLessThan(4096)
      expect(feedCommand(eventOf(label), FACTS, ID)).toEqual({ line: BY_IDS, places: [], fromFile: false })
    }
  })

  it('counts bytes, not marks: a path with letters beyond ASCII is longer than it looks', () => {
    const facts = scriptIn(mark(0xe9).repeat(30))
    const name = nameOver(1, facts)
    const byNames = `${PRINTS}'{ "from": "${name}", "to": "Orders" }' | node "${facts.command.script}"${REACHES}`
    expect(byNames.length).toBeLessThan(LONGEST_LINE - 20)
    expect(bytes(byNames)).toBe(LONGEST_LINE + 1)
    expect(lineOf(name, facts)).toBe(`${PRINTS}'{ "from": "a", "to": "b" }' | node "${facts.command.script}"${REACHES}`)
    expect(lineOf(nameOver(0, facts), facts)).toContain('LLLL')
  })

  it('reads the event from the file on Unix too, where the line by ids is longer than the bound', () => {
    const facts = scriptIn('d'.repeat(890))
    const command = feedCommand(eventOf('Planner'), facts, ID)
    expect(command).toEqual({ line: `node "${facts.command.script}"${REACHES}${READS_THE_FILE}`, places: [], fromFile: true })
    expect(bytes(lineOf('Planner', facts))).toBeLessThanOrEqual(LONGEST_LINE)
    expect(bytes(BY_IDS) - bytes(FACTS.command.script) + bytes(facts.command.script)).toBeGreaterThan(LONGEST_LINE)
  })

  it('offers the line of the file at 1,000 bytes, and no line and no place at one more', () => {
    const lineIn = (letters: number) => feedCommand(eventOf('Planner'), scriptIn('d'.repeat(letters)), ID)
    const fits = LONGEST_LINE - bytes(`node "${scriptIn('').command.script}"${REACHES}${READS_THE_FILE}`)
    expect(lineIn(fits)).toEqual({ line: `node "${scriptIn('d'.repeat(fits)).command.script}"${REACHES}${READS_THE_FILE}`, places: [], fromFile: true })
    expect(bytes(lineIn(fits).line ?? '')).toBe(LONGEST_LINE)
    expect(lineIn(fits + 1)).toEqual(NO_LINE)
    expect(lineIn(950)).toEqual(NO_LINE)
  })

  it('offers no line where a long address or a long id makes the line of the file too long', () => {
    const address = `http://${'h'.repeat(1100)}.example:4317`
    expect(feedCommand(eventOf('Planner'), { ...FACTS, address }, ID)).toEqual(NO_LINE)
    expect(feedCommand(eventOf('Planner'), { ...scriptIn('d'.repeat(1200)), address }, `${SINGLE}x`.repeat(2000))).toEqual(NO_LINE)
  })

  it('keeps the place of a mark in a line that fits, and offers no line where the path beside it is too long', () => {
    const windows = (folder: string) => ({ address: 'http://[::1]:4317', command: { script: `C:${BACKSLASH}${folder}${BACKSLASH}cli${BACKSLASH}bin.js`, built: true } })
    const { line, places, said } = feedCommand(eventOf('Planner'), windows('tools'), ID)
    expect(line).toContain(`--server ${LINE_PLACE.address.word}${READS_THE_FILE}`)
    expect(places).toEqual(['address'])
    expect(said).toContain(`${LINE_PLACE.address.word}: it holds a square bracket`)
    expect(feedCommand(eventOf('Planner'), windows('d'.repeat(1200)), ID)).toEqual(NO_LINE)
  })

  it('measures a line that has a place with the path typed into it: a name that fills the line as laid gives way to the ids', () => {
    const facts = scriptIn(`${NO_WIDTH}${'d'.repeat(100)}`)
    const command = feedCommand(eventOf(nameOver(0, facts)), facts, ID)
    expect(command.line).toBe(`${PRINTS}'{ "from": "a", "to": "b" }' | node ${LINE_PLACE.script.word}${REACHES}`)
    expect(command.places).toEqual(['script'])
    expect(bytes(asTyped(command.line ?? '', command.places, facts))).toBeLessThanOrEqual(LONGEST_LINE)
    expect(lineOf('Planner', facts)).toContain('"from": "Planner"')
  })

  it('offers no line where the id of the diagram and the path that is typed are longer together than the bound', () => {
    const facts = scriptIn(`${NO_WIDTH}${'d'.repeat(810)}`)
    const id = `x${FORM}`.padEnd(170, 'i')
    expect(bytes(`node ${LINE_PLACE.script.word} live '${id}' --server ${FACTS.address}${READS_THE_FILE}`)).toBeLessThan(300)
    expect(feedCommand(eventOf('Web'), facts, id)).toEqual(NO_LINE)
    const shorter = scriptIn(`${NO_WIDTH}${'d'.repeat(500)}`)
    const { line, places } = feedCommand(eventOf('Web'), shorter, id)
    expect(line).toContain(`node ${LINE_PLACE.script.word} live `)
    expect(bytes(asTyped(line ?? '', places, shorter))).toBeLessThanOrEqual(LONGEST_LINE)
  })

  it('counts every mark of a typed path the longest way that it is written: a path of marks that a shell reads is typed with two for each', () => {
    const folder = (dollars: number): string => `${NO_WIDTH}${mark(0x24).repeat(dollars)}`
    const room = LONGEST_LINE - bytes(asTyped(`node ${LINE_PLACE.script.word}${REACHES}${READS_THE_FILE}`, ['script'], scriptIn(folder(0))))
    // The rule counts the mark of no width four bytes longer than these rows type it: two dollar signs.
    expect(feedCommand(eventOf('Planner'), scriptIn(folder(Math.floor(room / 2) - 2)), ID)).toMatchObject({ places: ['script'], fromFile: true })
    expect(feedCommand(eventOf('Planner'), scriptIn(folder(Math.floor(room / 2) + 1)), ID)).toEqual(NO_LINE)
  })

  it('lays no line that is longer than the bound with its places typed out, over 10,000 made-up paths, addresses, names and ids', () => {
    let seed = 20261221
    const next = (): number => {
      seed = (seed + 0x6d2b79f5) | 0
      let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
    }
    const pick = <One>(of: readonly One[]): One => of[Math.floor(next() * of.length)]
    const UNSEEN = [NO_WIDTH, mark(0x202e), mark(0x07), mark(0x1b), mark(0xfeff), mark(0xe0001)]
    const READ = [mark(0x24), mark(0x22), mark(0x60), BACKSLASH, mark(0x25), mark(0x21), 'd', ' ', mark(0x4e2d), SINGLE]
    const LENGTHS = [0, 1, 20, 57, 120, 300, 480, 700, 828, 900, 940, 1000, 1300]
    const path = (): string => `${pick(UNSEEN)}${pick(READ).repeat(pick(LENGTHS))}${pick(['', 'd'.repeat(pick(LENGTHS))])}`
    const ROOTS = ['/opt/', '/srv/', `C:${BACKSLASH}`, '']
    const IDS = [ID, `x${FORM}`.padEnd(170, 'i'), `${SINGLE}x`.repeat(40)]
    let typedIn = 0
    let none = 0
    let longest = 0
    for (let row = 0; row < 10000; row++) {
      const facts = { address: pick([FACTS.address, `http://${pick(UNSEEN)}host:4317`]), command: { script: `${pick(ROOTS)}${path()}/cli/bin.js`, built: true } }
      const command = feedCommand(eventOf(pick(['Web', 'L'.repeat(pick(LENGTHS)), FORM.repeat(pick([1, 30, 60]))])), facts, pick(IDS))
      if (command.line === undefined) {
        none++
        continue
      }
      expect(command.places.length, `row ${row}`).toBeGreaterThan(0)
      const typed = bytes(asTyped(command.line, command.places, facts))
      expect(typed, `row ${row}: ${command.line.slice(0, 80)}`).toBeLessThanOrEqual(LONGEST_LINE)
      longest = Math.max(longest, typed)
      typedIn++
    }
    // The walk meets lines with a place whose typed form comes near the bound, and rooms with no line.
    expect(typedIn).toBeGreaterThan(1000)
    expect(none).toBeGreaterThan(1000)
    expect(longest).toBeGreaterThan(LONGEST_LINE - 40)
  })

  it('lays a line within the bound or none, and a place for a mark alone, over made-up names, paths, addresses and ids', () => {
    let seed = 20261220
    const next = (): number => {
      seed = (seed + 0x6d2b79f5) | 0
      let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
    }
    const pick = <One>(of: readonly One[]): One => of[Math.floor(next() * of.length)]
    const LETTERS = ['a', 'L', ' ', FORM, SINGLE, BACKSLASH, mark(0x22), mark(0xe9), mark(0x4e2d), mark(0x1f600), mark(0x202e), mark(0x60)]
    const LENGTHS = [0, 1, 30, 120, 400, 480, 900, 1000, 1100, 2000, 4034, 4096, 5000]
    const text = (lengths: readonly number[] = LENGTHS): string => {
      const letter = pick(LETTERS)
      return `${pick(LETTERS)}${letter.repeat(Math.floor(pick(lengths) / letter.length))}`
    }
    const ROOTS = ['/opt/', '/srv/', `C:${BACKSLASH}`, `${BACKSLASH}${BACKSLASH}share${BACKSLASH}`, '']
    let byNames = 0
    let byFile = 0
    let none = 0
    for (let row = 0; row < 3000; row++) {
      const facts = { address: `http://${text()}:4317`, command: { script: `${pick(ROOTS)}${text()}/cli/bin.js`, built: true } }
      const command = feedCommand(eventOf(text()), facts, text([0, 1, 30, 80, 120, 4096]))
      const { line, fromFile } = command
      if (line === undefined) {
        expect(command, `row ${row}`).toEqual(NO_LINE)
        none++
        continue
      }
      expect(bytes(line), `row ${row}: ${line.slice(0, 80)}`).toBeLessThanOrEqual(LONGEST_LINE)
      expect(command.places, `row ${row}`).toEqual(placesLaid({ script: scriptWord(facts.command.script), address: addressWord(facts) }))
      expect(line.endsWith(READS_THE_FILE), `row ${row}`).toBe(fromFile)
      expect(line.startsWith(PRINTS), `row ${row}`).toBe(!fromFile)
      if (fromFile) byFile++
      else if (!line.includes('"from": "a", "to": "b"')) byNames++
    }
    // The walk meets each of the three kinds of line, and a room with none.
    expect(byNames).toBeGreaterThan(20)
    expect(byFile).toBeGreaterThan(20)
    expect(none).toBeGreaterThan(20)
  })
})
