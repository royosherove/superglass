import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sizeWords } from '../src/files/words'
import { COPY_COMMANDS } from '../src/ui/linked/words'
import { LINKED_FOLDER, MOST_ADDRESSES, listCopies, sha256Of } from './linkedCopies'
import type { ListedCopy } from './linkedCopies'
import { LIST_COMMAND, copiesSaid } from './linkedList'

/** A row of the list as the folder's reader answers it. */
const copy = (more: Partial<ListedCopy> = {}): ListedCopy => ({ hash: 'a'.repeat(64), host: 'diagrams.example', fetched: '2026-12-05T16:12:00.000Z', bytes: 2048, fetchedHere: false, ...more })
const linesOf = (copies: ListedCopy[], more = false): string[] => copiesSaid({ copies, more }).split('\n')
/** The lines of the copies: all but the head and the last line, which says where a person forgets one. */
const rowsOf = (copies: ListedCopy[]): string[] => linesOf(copies).slice(1, -1)

describe('the kept copies of linked diagrams as a program reads them', () => {
  it('names the command of the app by the title that the app gives it', () => {
    expect(LIST_COMMAND).toBe(COPY_COMMANDS.list)
  })

  it('says one copy on one line: its host in quotation marks, when it was downloaded, what its files weigh and that this running server downloaded it', () => {
    expect(rowsOf([copy({ fetchedHere: true })])).toEqual([`- "diagrams.example", downloaded 2026-12-05T16:12:00.000Z, ${sizeWords(2048)}: this running server downloaded it.`])
  })

  it('says of a copy that this running server did not download that its host and its time are what the folder says and that no address was checked', () => {
    expect(rowsOf([copy()])).toEqual([`- "diagrams.example", downloaded 2026-12-05T16:12:00.000Z, ${sizeWords(2048)}: the host and the time are what the folder says. This running server did not download this copy and checked no address.`])
  })

  it('lists the newest download first and counts the copies in its head', () => {
    const lines = linesOf([copy({ host: 'older.example', fetched: '2026-11-30T08:00:00.000Z' }), copy({ host: 'newer.example', fetched: '2026-12-06T08:00:00.000Z' })])
    expect(lines[0]).toBe('Kept copies of linked diagrams in this workspace, the newest download first (2):')
    expect(lines.slice(1, -1).map((line) => line.slice(0, line.indexOf(',')))).toEqual(['- "newer.example"', '- "older.example"'])
  })

  it('ends a list that is not empty with where a person forgets a copy, by the title of the command of the app', () => {
    expect(linesOf([copy()]).at(-1)).toBe(`Only a person can forget a copy: in the app, choose “${COPY_COMMANDS.list}” in the list of commands.`)
  })

  it('says one line where the workspace keeps no copy', () => {
    expect(linesOf([])).toEqual(['This workspace keeps no copy of a linked diagram.'])
  })

  it('says that the folder holds more than was looked at, before the last line', () => {
    expect(linesOf([copy()], true).at(-2)).toBe('The folder holds more than was looked at: this list is not whole.')
    expect(linesOf([], true)).toHaveLength(2)
  })

  it('writes the time anew in the form that the server writes, and gives a copy whose time is no time no line', () => {
    expect(rowsOf([copy({ fetched: '2026-12-05' })])[0]).toContain('downloaded 2026-12-05T00:00:00.000Z,')
    expect(linesOf([copy({ fetched: 'yesterday, or so the file says' })])).toEqual(['This workspace keeps no copy of a linked diagram.'])
  })

  it('keeps a host on its line and in its marks, whatever its letters are', () => {
    // A mark that turns the direction of the text, a line break, an escape, markup and a quotation mark, each by its number.
    const hostile = [0x202e, 0x0a, 0x1b, 0x3c, 0x62, 0x3e, 0x22].map((point) => String.fromCodePoint(point)).join('')
    const rows = rowsOf([copy({ host: `a${hostile}.example` })])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatch(/^- "a\\u202e \\u001b<b>\\"\.example", downloaded /)
    expect(rows[0]).toMatch(/^[\x20-\x7e]+$/)
  })

  it('stays under 100,000 letters with as many copies as a list has, each of the longest host', () => {
    const longest = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`
    const said = copiesSaid({ copies: Array.from({ length: MOST_ADDRESSES }, () => copy({ host: longest, bytes: 500 * 1024 * 1024 })), more: true })
    expect(longest).toHaveLength(253)
    expect(said.split('\n')).toHaveLength(MOST_ADDRESSES + 3)
    expect(said.length).toBeLessThan(100_000)
  })
})

describe('the kept copies of a folder that came from somebody else, as a program reads them', () => {
  let dir: string
  let folder: string
  const WRITTEN = '{"a diagram":"as the server writes one"}'
  const hashOf = (n: number): string => sha256Of(`an address that nobody here knows ${n}`)
  const smallText = (host: string, fetched = '2026-12-05T16:12:00.000Z'): string => JSON.stringify({ version: 1, host, fetched, bytes: 1234, sha256: 'a'.repeat(64), written: sha256Of(WRITTEN) })
  function lay(hash: string, small: string): void {
    mkdirSync(folder, { recursive: true })
    writeFileSync(path.join(folder, `${hash}.json`), WRITTEN)
    writeFileSync(path.join(folder, `${hash}.meta.json`), small)
  }
  const said = (): string[] => copiesSaid(listCopies(dir)).split('\n')

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'linked-list-'))
    folder = path.join(dir, LINKED_FOLDER)
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('gives a line to a plain host alone: a host or a time with a mark that is not plain gets none, and every letter of the lines of the copies is printable ASCII', () => {
    const turned = String.fromCodePoint(0x202e)
    const broken = String.fromCodePoint(0x0a)
    lay(hashOf(1), smallText('plain.example'))
    lay(hashOf(2), smallText(`turned${turned}.example`))
    lay(hashOf(3), smallText(`two${broken}lines.example`))
    lay(hashOf(4), smallText(`<b>marked</b>.example`))
    lay(hashOf(5), smallText('timed.example', `2026-12-05T16:12:00.000Z${broken}- "another.example"`))
    const lines = said()
    expect(lines).toHaveLength(3)
    expect(lines[1]).toMatch(/^- "plain\.example", downloaded 2026-12-05T16:12:00\.000Z, /)
    expect(lines[1]).toMatch(/^[\x20-\x7e]+$/)
    expect(lines[1]).toContain('what the folder says')
  })

  it(`lists ${MOST_ADDRESSES} copies of a fuller folder and says that it holds more`, () => {
    for (let n = 0; n <= MOST_ADDRESSES; n += 1) lay(hashOf(n), smallText(`host-${n}.example`))
    const lines = said()
    expect(lines).toHaveLength(MOST_ADDRESSES + 3)
    expect(lines.at(-2)).toBe('The folder holds more than was looked at: this list is not whole.')
  })

  it('says the one line of an empty list where the workspace has no such folder, and makes none', () => {
    expect(said()).toEqual(['This workspace keeps no copy of a linked diagram.'])
    expect(existsSync(folder)).toBe(false)
  })
})
