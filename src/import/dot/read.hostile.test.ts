import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestAndLast, roomFor } from '../../testing/time'
import { IMPORT_LIMITS } from '../limits'
import { DOT_LIMITS } from './limits'
import { bytesOf, defaults, digraph, edge, node, set } from './testing/file'
import { labelsOf, leftOutOf, opened, refusalOf } from './testing/read'
import { textOf } from './text'
import { walk } from './walk'

const MOST = IMPORT_LIMITS.laidOfEach
const names = (letter: string, count: number): string[] => Array.from({ length: count }, (_, at) => `${letter}${at + 1}`)
/** A label of escapes that fills a file to its bound, less the room of a thousand short statements beside it. */
const fileOf = (escapes: string): string => escapes.repeat(Math.floor((DOT_LIMITS.fileBytes - 32 * 1024) / escapes.length))
/** The slowest run that was measured of a file whose thousand labels are such a label, in seconds: 1.45 on a machine of 64 cores. */
const SHARED_LABEL_SECONDS = 2

describe('a DOT file that means harm', () => {
  it('refuses a file over its bound before a byte of it is read', () => {
    const asked: PropertyKey[] = []
    const bytes = new Proxy(new Uint8Array(DOT_LIMITS.fileBytes + 1), {
      get(file, key) {
        asked.push(key)
        return key === 'byteLength' ? file.byteLength : expect.unreachable('a byte was read')
      },
    })
    expect(textOf(bytes)).toEqual({ kind: 'tooLarge' })
    expect(asked).toEqual(['byteLength'])
    expect(DOT_LIMITS.fileBytes).toBe(8 * 1024 * 1024)
  })

  it('reads a file at its bound', () => {
    const bytes = new Uint8Array(DOT_LIMITS.fileBytes).fill(0x20)
    bytes.set(bytesOf('digraph{a}'))
    const text = textOf(bytes)
    expect(typeof text === 'string' && labelsOf(opened(text))).toEqual(['a'])
  })

  it.each([
    [[0xff, 0xfe, 0x64, 0x00, 0x69, 0x00], 'UTF-16 with its mark, the low byte first'],
    [[0xfe, 0xff, 0x00, 0x64, 0x00, 0x69], 'UTF-16 with its mark, the high byte first'],
    [[0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1], 'bytes that are no text'],
    [[0x64, 0x69, 0xc3], 'UTF-8 that is cut inside a letter'],
  ])('says that %j is no UTF-8 text (%s)', (bytes) => {
    expect(textOf(Uint8Array.from(bytes))).toEqual({ kind: 'notText' })
  })

  it('reads past the byte order mark of UTF-8', () => {
    const text = textOf(Uint8Array.from([0xef, 0xbb, 0xbf, ...bytesOf('digraph{a}')]))
    expect(typeof text === 'string' && labelsOf(opened(text))).toEqual(['a'])
  })

  it('opens a thousand nodes and refuses a thousand and one, with the count', () => {
    expect(labelsOf(opened(digraph(names('n', MOST).join(' '))))).toHaveLength(MOST)
    expect(refusalOf(digraph(names('n', MOST + 1).join(' ')))).toEqual({ kind: 'tooMany', shapes: MOST + 1, connectors: 0, most: MOST })
  })

  it('counts nodes and clusters together, each name once, far past the bound', () => {
    const many = names('n', 5_000)
    const text = digraph(many.join(' '), many.join(' -> '), 'subgraph cluster_a { n1 } subgraph cluster_b { n2 } subgraph cluster_a { n3 }')
    expect(refusalOf(text)).toEqual({ kind: 'tooMany', shapes: 5_002, connectors: 4_999, most: MOST })
  })

  it('refuses a fan-out by the product of its ends, with no pair of it walked', () => {
    const fan = edge([set(...names('a', 40)), set(...names('b', 40))])
    expect(refusalOf(digraph(fan))).toEqual({ kind: 'tooMany', shapes: 80, connectors: 1_600, most: MOST })
    const reading = walk(digraph(edge(Array.from({ length: 30 }, (_, at) => set(...names(`s${at}_`, 1_000))))))
    reading.on(Infinity)
    expect(reading.end()).toEqual({ kind: 'tooMany', shapes: 30_000, connectors: 29_000_000, most: MOST })
  })

  it('opens a fan-out of a thousand connectors and refuses one more', () => {
    expect(opened(digraph(edge([set(...names('a', 25)), set(...names('b', 40))]))).drawn.connectors).toHaveLength(MOST)
    expect(refusalOf(digraph(edge([set(...names('a', 25)), set(...names('b', 40))]), edge(['a1', 'b1'])))).toMatchObject({ kind: 'tooMany', connectors: MOST + 1 })
  })

  it('counts an edge of a strict graph once however often it is written', () => {
    const again = Array.from({ length: MOST + 5 }, () => edge(['a', 'b']))
    expect(opened(`strict ${digraph(...again)}`).drawn.connectors).toHaveLength(1)
    expect(refusalOf(digraph(...again))).toMatchObject({ kind: 'tooMany', connectors: MOST + 5 })
    const fan = edge([set(...names('a', 40)), set(...names('b', 40))])
    expect(refusalOf(`strict ${digraph(fan, fan)}`)).toMatchObject({ kind: 'tooMany', shapes: 80 })
  })

  it('keeps the open braces in a list of sixty-four and refuses the sixty-fifth', () => {
    const inside = (braces: number): string => `digraph ${'{'.repeat(braces)} a ${'}'.repeat(braces)}`
    expect(labelsOf(opened(inside(IMPORT_LIMITS.depth)))).toEqual(['a'])
    expect(refusalOf(inside(IMPORT_LIMITS.depth + 1))).toEqual({ kind: 'tooDeep' })
    expect(refusalOf(`digraph ${'{'.repeat(200_000)}`)).toEqual({ kind: 'tooDeep' })
  })

  it('steps over angle brackets inside one another by a count, however many', () => {
    const deep = 200_000
    const read = opened(`digraph { a [label=${'<'.repeat(deep)}x${'>'.repeat(deep)}]; b }`)
    expect(labelsOf(read)).toEqual(['a', 'b'])
  })

  it('keeps a node by its name whatever the name is', () => {
    const read = opened(digraph(node('__proto__'), node('constructor'), node('toString'), edge(['__proto__', 'constructor']), edge(['hasOwnProperty', 'toString'])))
    expect(labelsOf(read)).toEqual(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])
    expect(read.drawn.connectors).toHaveLength(2)
  })

  it('cuts a name of a megabyte to the label that is kept, and counts the cut', () => {
    const long = 'x'.repeat(1_048_576)
    const read = opened(digraph(node(long), edge([long, 'b'], { label: long })))
    expect(read.drawn.shapes.map((shape) => shape.label.length)).toEqual([DOT_LIMITS.labelCharacters, 1])
    expect(read.drawn.connectors[0].label).toHaveLength(DOT_LIMITS.labelCharacters)
    expect(leftOutOf(read, 'notRead')).toBe(2)
  })

  it('writes the escapes of a label out while it cuts, so that the label never grows past its bound', () => {
    const read = opened(digraph(node('a', { label: '\\\\'.repeat(400_000) }), node('b', { label: '\\N'.repeat(400_000) })))
    expect(read.drawn.shapes.map((shape) => shape.label.length)).toEqual([DOT_LIMITS.labelCharacters, DOT_LIMITS.labelCharacters])
  })

  it('keeps no more characters of labels in all than a diagram may hold', () => {
    const long = 'y'.repeat(DOT_LIMITS.labelCharacters)
    const read = opened(digraph(...names('n', 150).map((name) => node(name, { label: long }))))
    const kept = read.drawn.shapes.reduce((sum, shape) => sum + shape.label.length, 0)
    expect(kept).toBe(IMPORT_LIMITS.labelCharactersInAll)
    expect(leftOutOf(read, 'notRead')).toBe(50)
  })

  it.each([
    ['digraph { a -> b', 'a brace'],
    ['digraph { a [label="never closed] }', 'a quote'],
    ['digraph { a /* never closed }', 'a comment'],
    ['digraph { a [label=<<b>never closed] }', 'an angle bracket'],
    ['digraph { a [label=x }', 'a list'],
  ])('says that %j is damaged: it never closes %s', (text) => {
    expect(refusalOf(text)).toEqual({ kind: 'damaged' })
  })

  it('keeps no value of a key that names a file or an address, in the drawing or in what was left out', () => {
    const secret = 'Zanzibar'
    const read = opened(
      digraph(
        `fontpath="/opt/${secret}/fonts"; imagepath="/opt/${secret}"; stylesheet="/srv/${secret}.css"; URL="http://127.0.0.1:9/${secret}";`,
        node('a', { image: `/opt/${secret}/a.png`, URL: `http://127.0.0.1:9/${secret}`, href: `http://127.0.0.1:9/${secret}`, tooltip: secret, target: secret }),
        node('b', { shapefile: `/opt/${secret}/b.ps`, shape: 'epsf', label: `<<table><tr><td><IMG SRC="/opt/${secret}/c.png"/></td></tr></table>>` }),
        edge(['a', 'b'], { headURL: `http://127.0.0.1:9/${secret}`, labelhref: secret, edgetooltip: secret, tailtarget: secret }),
        `subgraph cluster_c { URL="http://127.0.0.1:9/${secret}"; c }`,
      ),
    )
    expect(JSON.stringify(read)).not.toContain(secret)
    expect(labelsOf(read)).toEqual(['a', 'b', 'c'])
    expect(leftOutOf(read, 'links')).toBe(3)
    expect(leftOutOf(read, 'pictures')).toBe(2)
  })

  it('can be taken up again where it stopped, and says how far the count is', () => {
    const text = digraph(...names('n', 300).map((name) => node(name)), edge(names('n', 300)))
    const reading = walk(text)
    let steps = 0
    for (let until = 64; reading.on(until); until += 64) steps++
    expect(steps).toBeGreaterThan(20)
    expect(reading.counts()).toEqual({ shapes: 300, connectors: 299 })
    const whole = reading.end()
    expect('kind' in whole ? whole.kind : whole.nodes.length).toBe(300)
  })

  itByTheClock(
    'reads a thousand nodes that share 8 MB of a label whose escapes stand for nothing within seconds, each label empty',
    () => {
      const text = digraph(defaults('node', { label: fileOf('\\G') }), ...names('n', MOST).map((name) => node(name)))
      expect(text.length).toBeLessThanOrEqual(DOT_LIMITS.fileBytes)
      const { ms, last } = quickestAndLast(3, () => opened(text))
      expect(ms).toBeLessThan(roomFor(SHARED_LABEL_SECONDS))
      expect(new Set(labelsOf(last))).toEqual(new Set(['']))
      expect(leftOutOf(last, 'notRead')).toBe(MOST)
    },
    4 * roomFor(SHARED_LABEL_SECONDS),
  )

  itByTheClock(
    'reads a thousand edges between empty names that share 8 MB of such a label within seconds, none with a label',
    () => {
      const text = digraph(defaults('edge', { label: fileOf('\\T\\H') }), ...Array.from({ length: MOST }, () => edge(['', ''])))
      expect(text.length).toBeLessThanOrEqual(DOT_LIMITS.fileBytes)
      const { ms, last } = quickestAndLast(3, () => opened(text))
      expect(ms).toBeLessThan(roomFor(SHARED_LABEL_SECONDS))
      expect(last.drawn.connectors.filter((connector) => connector.label === undefined)).toHaveLength(MOST)
      expect(leftOutOf(last, 'notRead')).toBe(MOST)
    },
    4 * roomFor(SHARED_LABEL_SECONDS),
  )
})
