import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { READ_BOUNDS, TEXT_REFUSED, readDefinitionText } from './definitionText'
import type { TextRead } from './definitionText'
import { writeLine } from './oneLine'
import type { Line, Pair } from './oneLine'
import { madePairs, seeded } from './testing'
import { writeYaml } from './yaml'

const kept = (name: string): string => readFileSync(new URL(`./kept/${name}.definition.yaml`, import.meta.url), 'utf8')
const sign = (code: number): string => String.fromCharCode(code)
const BREAK = sign(10)
const lines = (...each: string[]): string => each.map((line) => `${line}${BREAK}`).join('')

function head(text: string): readonly Pair[] {
  const read = readDefinitionText(text)
  if ('refused' in read) throw new Error(JSON.stringify(read.refused))
  return read.head
}
const refusal = (text: string): unknown => {
  const read: TextRead = readDefinitionText(text)
  return 'refused' in read ? read.refused : undefined
}
const own = (key: string, line: number): object => ({ kind: 'own', key, line })

const HALF = /[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g
const whole = (text: string): string => text.replace(HALF, (found) => (found.length > 1 ? found : sign(0xfffd)))
/** The tree as it comes back: a text that cannot stand bare stood in quotes, and half a pair is the mark of no letter. */
function asWritten(line: Line): Line {
  if (line.kind === 'text') return { kind: 'text', text: whole(line.text), quoted: line.quoted || writeLine({ ...line, quoted: false }) !== line.text }
  if (line.kind === 'list') return { kind: 'list', items: line.items.map(asWritten) }
  if (line.kind === 'mapping') return { kind: 'mapping', pairs: line.pairs.map(([key, value]): Pair => [key, asWritten(value)]) }
  return line
}

describe('the text of a definition file as its tree', () => {
  it.each(['first', 'second'])('reads the kept %s file, and the tree written again is the file to the byte', (name) => {
    expect(writeYaml(head(kept(name)))).toBe(kept(name))
  })

  it('reads the keys of the head in the order of the file, each value as its line reads', () => {
    expect(head(lines('definition: 1', 'name: "City bikes"', 'line:', '  - { gate: merge }', '  - station: build', '    needs: { max-attempts: 3 }'))).toEqual([
      ['definition', { kind: 'text', text: '1', quoted: false }],
      ['name', { kind: 'text', text: 'City bikes', quoted: true }],
      [
        'line',
        {
          kind: 'list',
          items: [
            { kind: 'mapping', pairs: [['gate', { kind: 'text', text: 'merge', quoted: false }]] },
            {
              kind: 'mapping',
              pairs: [
                ['station', { kind: 'text', text: 'build', quoted: false }],
                ['needs', { kind: 'mapping', pairs: [['max-attempts', { kind: 'text', text: '3', quoted: false }]] }],
              ],
            },
          ],
        },
      ],
    ])
  })

  it('reads 5,000 made trees back as they were written, and writes each again to the byte', () => {
    const random = seeded(2757)
    let wide = 0
    for (let made = 0; made < 5000; made += 1) {
      const tree = madePairs(random, 1 + Math.floor(random() * 5), 4)
      const text = writeYaml(tree)
      const read = readDefinitionText(text)
      if ('refused' in read) throw new Error(`${JSON.stringify(read.refused)} in ${JSON.stringify(text)}`)
      expect(read.head).toEqual(tree.map(([key, value]): Pair => [key, asWritten(value)]))
      expect(writeYaml(read.head)).toBe(text)
      if (text.split(BREAK).length - 1 > tree.length) wide += 1
    }
    expect(wide).toBeGreaterThan(500)
  })

  it('takes what an editor or a checkout adds: a byte order mark, carriage returns, blank lines, blanks at the end of a line and whole lines of comment', () => {
    const plain = kept('first')
    const edited = `${sign(0xfeff)}# kept by hand${BREAK}${plain
      .split(BREAK)
      .map((line, at) => (at === 2 ? `${line}  ${BREAK}${BREAK}    # a note` : line))
      .join(`${sign(13)}${BREAK}`)}`
    expect(head(edited)).toEqual(head(plain))
  })

  it('reads a text of 200 letters that the writer never breaks, and a tilde as nothing', () => {
    const long = 'word '.repeat(40).trim()
    const text = writeYaml([['about', { kind: 'text', text: long, quoted: true }], ['egress-cost', { kind: 'nothing' }]])
    expect(head(text)).toEqual([['about', { kind: 'text', text: long, quoted: true }], ['egress-cost', { kind: 'nothing' }]])
  })

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])('keeps the key %s as a pair, on a line of its own and inside braces', (key) => {
    const tree: Pair[] = [['product', { kind: 'mapping', pairs: [[key, { kind: 'mapping', pairs: [['is', { kind: 'text', text: 'relational-db', quoted: false }]] }]] }], [key, { kind: 'text', text: 'x'.repeat(120), quoted: true }]]
    expect(head(writeYaml(tree))).toEqual(tree)
    expect(Object.keys(Object.prototype)).toEqual([])
  })
})

/** A text for each key of the table of refusals, and the line that the refusal names. */
const REFUSED: Readonly<Record<string, readonly [text: string, line: number]>> = {
  tab: [lines('line:', `${sign(9)}- a`), 2],
  control: [lines(`name: "a${sign(7)}b"`), 1],
  indent: [lines('a:', '   b: 1'), 2],
  twice: [lines('a: 1', 'b: 2', 'a: 3'), 3],
  anchor: [lines('a: &x 1'), 1],
  alias: [lines('a: 1', 'b: *x'), 2],
  tag: [lines('a: !!str 1'), 1],
  mergeKey: [lines('a:', '  <<: { b: 1 }'), 2],
  severalLines: [lines('a: |', '  text'), 1],
  document: [lines('a: 1', '---', 'b: 2'), 2],
  directive: [lines('%YAML 1.2', 'a: 1'), 1],
  questionKey: [lines('? a', ': 1'), 1],
  commentBehind: [lines('a: 1 # one'), 1],
  goesOn: [lines('a: one', '  two'), 2],
  noValue: [lines('a:', 'b: 1'), 1],
  bareKey: [lines('a b: 1'), 1],
  emptyKey: [lines('"": 1'), 1],
  noKey: [lines('a: 1', 'words'), 2],
  mixed: [lines('a:', '  - 1', '  b: 2'), 3],
  value: [lines('a: "open'), 1],
  levels: [lines('a:', `  ${'- '.repeat(10_000)}x`), 2],
  entries: [Array.from({ length: READ_BOUNDS.entries + 1 }, (_, at) => `k${at}: 1${BREAK}`).join(''), READ_BOUNDS.entries + 1],
  lines: [`#${BREAK}`.repeat(READ_BOUNDS.lines + 1), READ_BOUNDS.lines + 1],
  lineLetters: [`a: ${'x'.repeat(1024 * 1024)}`, 1],
}

describe('what the reader of a definition file refuses', () => {
  it('has a row for each key of its table', () => {
    expect(Object.keys(REFUSED).sort()).toEqual(Object.values(TEXT_REFUSED).sort())
  })

  it.each(Object.entries(REFUSED))('refuses by the key %s with the number of the line', (key, [text, line]) => {
    expect(refusal(text)).toEqual(own(key, line))
  })

  it.each([
    ['a comment inside brackets', lines('a: [b #c, d]'), 'commentBehind'],
    ['an anchor inside braces', lines('a: { b: &x 1 }'), 'anchor'],
    ['a second colon in a bare value', lines('a: b: c'), 'value'],
    ['a dash behind a key', lines('a: - b'), 'value'],
    ['a list at the column of its key', lines('a:', '- b'), 'noValue'],
    ['a dash with nothing beside it', lines('a:', '  -', '    b: 1'), 'noValue'],
    ['two blanks behind a dash', lines('a:', '  -  b'), 'indent'],
    ['a bare word that a reader would turn as a key', lines('on: 1'), 'bareKey'],
    ['a carriage return inside a line', lines(`a: b${sign(13)}c`), 'control'],
    ['a key of the head that stands deeper', lines('  a: 1'), 'indent'],
    ['an escape that the form does not write', lines('a: "b\\x41"'), 'value'],
  ])('refuses %s', (_, text, key) => {
    expect(refusal(text)).toMatchObject({ kind: 'own', key })
  })

  it('refuses a text of more letters than a file holds before it looks at one', () => {
    expect(refusal('x'.repeat(READ_BOUNDS.letters + 1))).toEqual({ kind: 'tooLarge' })
    expect(refusal(`#${'x'.repeat(998)}${BREAK}`.repeat(READ_BOUNDS.letters / 1000))).toBeUndefined()
  })

  it('refuses 100,000 lines of one letter at the first, and a megabyte of dashes by its levels', () => {
    expect(refusal(`a${BREAK}`.repeat(100_000))).toEqual(own('noKey', 1))
    expect(refusal(`a:${BREAK}  ${'- '.repeat(250_000)}`)).toEqual(own('lineLetters', 2))
    expect(refusal(`a:${BREAK}  ${'- '.repeat(200_000)}x`)).toEqual(own('levels', 2))
  })

  it('says no word of the file in a refusal', () => {
    for (const [text] of Object.values(REFUSED)) expect(Object.keys(refusal(text) ?? {}).sort()).toEqual(['key', 'kind', 'line'])
  })

  it('looks at twice as many letters for twice as many lines, of blanks, colons and dashes too', () => {
    const looked = (text: string): number => {
      const read = readDefinitionText(text)
      return 'refused' in read ? Number.NaN : read.looked
    }
    const rows = (count: number): string => Array.from({ length: count / 2 }, (_, at) => `k${String(at).padStart(4, '0')}:${BREAK}  - - { a: "b: c - d", "${' :-'.repeat(20)}": [] }${BREAK}`).join('')
    const [one, two] = [looked(rows(1000)), looked(rows(2000))]
    expect(one).toBeGreaterThan(0)
    expect(two).toBeLessThanOrEqual(2 * one)
  })
})
