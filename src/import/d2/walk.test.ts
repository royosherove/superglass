import { describe, expect, it } from 'vitest'
import { IMPORT_LIMITS } from '../limits'
import { PLANTUML_LIMITS } from '../plantuml/limits'
import { D2_LIMITS } from './limits'
import { bytesOf, d2, drawing, joins, labels, readBytes, refusal } from './testing/d2'

const arrow = { arrowStart: 'none', arrowEnd: 'arrow' }

describe('the walk of a D2 text: shapes, labels and kinds', () => {
  it('makes two boxes and one connector of two keys and an arrow, in the order of the file', async () => {
    const drawn = await drawing('first -> second')
    expect(drawn).toMatchObject({ shapes: [{ kind: 'box', label: 'first' }, { kind: 'box', label: 'second' }], zones: [], direction: 'down', parts: 1, leftOut: {} })
    expect(drawn.connectors).toEqual([{ from: { shape: 0 }, to: { shape: 1 }, style: arrow }])
  })

  it('takes the label after the colon, a quoted key with a dot in it, and one shape for a key in another letter case', async () => {
    const drawn = await drawing(d2('Orders: The orders', '"v1.2": Release', 'orders -> ORDERS', "'it''s': \"two\\nlines\"", 'plain words here'))
    expect(labels(drawn)).toEqual(['The orders', 'Release', 'two\nlines', 'plain words here'])
    expect(joins(drawn)).toEqual(['The orders > The orders'])
  })

  it('keeps the first spelling of a key as its label, and the key `label` over the words after the colon', async () => {
    expect(labels(await drawing(d2('Shop', 'shop.label: Store', 'db: Orders { label: Sales }', 'x: ""')))).toEqual(['Store', 'Sales', ''])
  })

  it('gives each shape word its kind, in both letter cases', async () => {
    const words = ['rectangle', 'square', 'circle', 'oval', 'diamond', 'hexagon', 'parallelogram', 'cloud', 'cylinder', 'queue', 'person', 'c4-person', 'text', 'code', 'Circle']
    const drawn = await drawing(d2(...words.map((word, nth) => `k${nth}.shape: ${word}`)))
    expect(drawn.shapes.map((shape) => shape.kind)).toEqual(['box', 'box', 'ellipse', 'ellipse', 'diamond', 'hexagon', 'parallelogram', 'cloud', 'cylinder', 'pipe', 'person', 'person', 'text', 'text', 'ellipse'])
    expect(drawn.leftOut).toEqual({})
  })

  it('makes a plain box of a word that the app has no kind for, and counts it', async () => {
    const drawn = await drawing(d2('a: { shape: page }', 'b.shape: stored_data', 'c.shape: nobody-knows', 'd: { shape: sequence_diagram }', 'e.shape: class'))
    expect(drawn.shapes.map((shape) => shape.kind)).toEqual(['box', 'box', 'box', 'box', 'box'])
    expect(drawn.leftOut).toEqual({ otherShapes: 3, sequences: 1 })
  })

  it('rounds a box whose border radius is over nought, said as a dotted key or as a map', async () => {
    const drawn = await drawing(d2('a.style.border-radius: 8', 'b: { style: { border-radius: 4 } }', 'c.style.border-radius: 0', 'd: { style.border-radius: 2 }'))
    expect(drawn.shapes.map((shape) => shape.kind)).toEqual(['roundedBox', 'roundedBox', 'box', 'roundedBox'])
    expect(drawn.leftOut).toEqual({})
  })

  it('counts a look that is the app’s own once for its shape, and makes no shape of a key that D2 keeps for itself', async () => {
    const drawn = await drawing(d2('a: { style.fill: red; style: { opacity: 0.4; font-size: 9 }; width: 300; near: top-center; tooltip: hello }', 'b.class: big', 'classes: { big: { style.bold: true } }', 'vars: { d2-config: { theme-id: 4 } }', 'c: { grid-rows: 2; label.near: x }'))
    expect(labels(drawn)).toEqual(['a', 'b', 'c'])
    expect(drawn.leftOut).toEqual({ styles: 2 })
  })

  it('takes a quoted key as a name whatever it says', async () => {
    expect(labels(await drawing(d2('"label"', "'shape': Square", '"_"')))).toEqual(['label', 'Square', '_'])
  })
})

describe('the walk of a D2 text: containers', () => {
  it('makes zones of containers three deep, each shape in its own, and each zone after the one around it', async () => {
    const drawn = await drawing(d2('cloud: Cloud {', '  vpc: { subnet: { api; db } ; gate }', '}', 'user'))
    expect(drawn.zones).toEqual([{ label: 'Cloud' }, { label: 'vpc', zone: 0 }, { label: 'subnet', zone: 1 }])
    expect(drawn.shapes).toEqual([
      { kind: 'box', label: 'api', zone: 2 },
      { kind: 'box', label: 'db', zone: 2 },
      { kind: 'box', label: 'gate', zone: 1 },
      { kind: 'box', label: 'user' },
    ])
  })

  it('reaches a shape by a dotted path and by `_`, and makes an end that was never declared', async () => {
    const drawn = await drawing(d2('a: { b }', 'c: { d; d -> _.a.b; _.x -> d }', 'a.b -> c.d', 'p.q -> r'))
    expect(drawn.zones.map((zone) => zone.label)).toEqual(['a', 'c', 'p'])
    expect(joins(drawn)).toEqual(['d > b', 'x > d', 'b > d', 'q > r'])
    expect(drawn.shapes.find((shape) => shape.label === 'x')).toEqual({ kind: 'box', label: 'x' })
  })

  it('ends a connector on a zone, and leaves out and counts one from a zone to itself', async () => {
    const drawn = await drawing(d2('a: { b }', 'c -> a', 'a -> a', 'a -> a.b'))
    expect(drawn.connectors.map(({ from, to }) => [from, to])).toEqual([
      [{ shape: 1 }, { zone: 0 }],
      [{ zone: 0 }, { shape: 0 }],
    ])
    expect(drawn.leftOut).toEqual({ notRead: 1 })
  })

  it('joins a container that is deeper than zones go to the last zone around it, and counts it', async () => {
    const deep = IMPORT_LIMITS.zonesDeep + 2
    const drawn = await drawing(`${Array.from({ length: deep }, (_, nth) => `z${nth}: {`).join(' ')} leaf ${'}'.repeat(deep)}`)
    expect(drawn.zones).toHaveLength(IMPORT_LIMITS.zonesDeep)
    expect(drawn.shapes).toEqual([{ kind: 'box', label: 'leaf', zone: IMPORT_LIMITS.zonesDeep - 1 }])
    expect(drawn.leftOut).toEqual({ merged: 2 })
  })

  it('makes one box of a table or a class with its rows as lines under its name, and ends a connector to a row on the table', async () => {
    const drawn = await drawing(d2('users: { shape: sql_table; id: int; name: text }', 'orders: { id: int; user_id: int { constraint: foreign_key }; shape: sql-table }', 'orders.user_id -> users.id', 'Parser: { shape: class; +read(): void }'))
    expect(drawn.shapes).toEqual([{ kind: 'box', label: 'users\nid: int\nname: text' }, { kind: 'box', label: 'orders\nid: int\nuser_id: int' }, { kind: 'box', label: 'Parser\n+read(): void' }])
    expect(drawn.zones).toEqual([])
    expect(drawn.connectors).toMatchObject([{ from: { shape: 1 }, to: { shape: 0 } }])
    expect(drawn.leftOut).toEqual({})
  })
})

describe('the walk of a D2 text: connections', () => {
  it('gives the four arrows their heads, with a longer shaft too, and turns `<-`', async () => {
    const drawn = await drawing(d2('a -> b', 'a -- b', 'a <-> b', 'a <- b', 'a --> b', 'a <-- b', 'a ---- b'))
    expect(drawn.connectors.map(({ from, to, style }) => [from, to, style?.arrowStart, style?.arrowEnd])).toEqual([
      [{ shape: 0 }, { shape: 1 }, 'none', 'arrow'],
      [{ shape: 0 }, { shape: 1 }, 'none', 'none'],
      [{ shape: 0 }, { shape: 1 }, 'arrow', 'arrow'],
      [{ shape: 1 }, { shape: 0 }, 'none', 'arrow'],
      [{ shape: 0 }, { shape: 1 }, 'none', 'arrow'],
      [{ shape: 1 }, { shape: 0 }, 'none', 'arrow'],
      [{ shape: 0 }, { shape: 1 }, 'none', 'none'],
    ])
  })

  it('makes each connector of a chain, with the label of the chain', async () => {
    const drawn = await drawing('a -> b -- c <- d: sends')
    expect(joins(drawn)).toEqual(['a > b', 'b > c', 'd > c'])
    expect(drawn.connectors.map((connector) => connector.label)).toEqual(['sends', 'sends', 'sends'])
  })

  it('keeps a hyphen and blanks inside a key, and a label that holds an arrow', async () => {
    const drawn = await drawing(d2('api-gateway -> my service: a -> b', 'x - y'))
    expect(labels(drawn)).toEqual(['api-gateway', 'my service', 'x - y'])
    expect(drawn.connectors[0]?.label).toBe('a -> b')
  })

  it('dashes a line whose stroke dash is over nought, as a dotted key and as a map', async () => {
    const drawn = await drawing(d2('a -> b: { style.stroke-dash: 3 }', 'a -> c: { style: { stroke-dash: 5 } }', 'a -> d: { style.stroke-dash: 0 }'))
    expect(drawn.connectors.map((connector) => connector.style?.dash)).toEqual(['dashed', 'dashed', undefined])
    expect(drawn.leftOut).toEqual({})
  })

  it('draws the arrowhead `circle` as a dot, and `diamond` as an arrow that is counted', async () => {
    const drawn = await drawing(d2('a -> b: { target-arrowhead.shape: circle }', 'a <-> c: { source-arrowhead: { shape: diamond }; target-arrowhead: 1 { shape: triangle } }', 'a <- d: { source-arrowhead.shape: circle }'))
    expect(drawn.connectors.map(({ style }) => [style?.arrowStart, style?.arrowEnd])).toEqual([
      ['none', 'dot'],
      ['arrow', 'arrow'],
      ['none', 'dot'],
    ])
    expect(drawn.leftOut).toEqual({ styles: 1 })
  })

  it('gives a connection that is there already its label, and counts another look of it under styles: it makes nothing', async () => {
    const drawn = await drawing(d2('a -> b', 'a -> b: second', '(a -> b)[0]: first { style.opacity: 0.4 }', '(a -> b)[1].style.animated: true', '(a -> b)[1].style.stroke-dash: 2', '(a -> b)[7]: none', '(b -> a)[0]: none', '(a -> b)[*].style.opacity: 1'))
    expect(labels(drawn)).toEqual(['a', 'b'])
    expect(drawn.connectors.map(({ label, style }) => [label, style?.dash])).toEqual([
      ['first', undefined],
      ['second', 'dashed'],
    ])
    expect(drawn.leftOut).toEqual({ styles: 2, notRead: 2, wildcards: 1 })
  })

  it('draws nothing of a key whose value is `null`, nor what stands in it, nor a connector to it: each is counted', async () => {
    const drawn = await drawing(d2('a -> blob', 'blob: { inner }', 'blob: null', 'a -> c', '(a -> c)[0]: null', 'keep: Null'))
    expect(labels(drawn)).toEqual(['a', 'c', 'Null'])
    expect(drawn).toMatchObject({ zones: [], connectors: [], leftOut: { removed: 3 } })
  })
})

describe('the walk of a D2 text: the board', () => {
  it.each([
    ['direction: right', 'right', {}],
    ['direction: left', 'right', { styles: 1 }],
    ['direction: down', 'down', {}],
    ['direction: up', 'down', { styles: 1 }],
    ['', 'down', {}],
    ['a: { direction: right }', 'down', {}],
  ])('lays out by the direction of the root: %s', async (line, direction, leftOut) => {
    expect(await drawing(d2(line, 'a -> b'))).toMatchObject({ direction, leftOut })
  })

  it('draws the root board alone and counts the others', async () => {
    const drawn = await drawing(d2('a -> b', 'layers: { one: { x -> y }; two: { z } }', 'scenarios: { busy: { a.label: Busy } }', 'steps: { 1: { q }; 2: { r } }'))
    expect(labels(drawn)).toEqual(['a', 'b'])
    expect(drawn).toMatchObject({ parts: 6, leftOut: {} })
  })

  it('passes over comments, and a `#` inside a word is a sign of the word', async () => {
    const drawn = await drawing(d2('# a line', 'a -> b # after an entry', '"""', 'c -> d', '"""', 'e: C# code', 'f: x;g'))
    expect(labels(drawn)).toEqual(['a', 'b', 'C# code', 'x', 'g'])
  })

  it('passes over a list', async () => {
    const drawn = await drawing(d2('a.class: [one; two]', 'b: [x; [y; "]"]] { c }', 'z'))
    expect(labels(drawn)).toEqual(['a', 'c', 'z'])
    expect(drawn).toMatchObject({ zones: [{ label: 'b' }], leftOut: { styles: 1 } })
  })

  it('gives the same drawing for the same text twice', async () => {
    const text = d2('b -> a: x', 'c: { d -> _.a }', 'a.shape: cloud')
    expect(await drawing(text)).toEqual(await drawing(text))
    expect(labels(await drawing(text))).toEqual(['b', 'a', 'd'])
  })
})

describe('the walk of a D2 text: block strings', () => {
  it('reads a block string with each fence as the label of a text shape, in plain characters', async () => {
    const drawn = await drawing(d2('note: |md', '  # A title -> not an arrow', '', '  b: { c } <b>bold</b>', '|', 'code: |||ts const x = a || b |||', 'two: ||md a | b ||', 'tick: |`md a | b `|', 'z'))
    expect(drawn.shapes).toEqual([
      { kind: 'text', label: 'A title -> not an arrow\n\nb: { c } <b>bold</b>' },
      { kind: 'text', label: 'const x = a || b' },
      { kind: 'text', label: 'a | b' },
      { kind: 'text', label: 'a | b' },
      { kind: 'box', label: 'z' },
    ])
    expect(drawn).toMatchObject({ zones: [], connectors: [], leftOut: {} })
  })

  it('keeps the shape that a key with a block string says, and makes a zone of one that holds shapes', async () => {
    const drawn = await drawing(d2('a: |md Alpha | { shape: cloud }', 'b: |md Beta | { c }', 'd.shape: hexagon', 'd: |md Delta |'))
    expect(drawn.shapes).toEqual([{ kind: 'cloud', label: 'Alpha' }, { kind: 'box', label: 'c', zone: 0 }, { kind: 'hexagon', label: 'Delta' }])
    expect(drawn.zones).toEqual([{ label: 'Beta' }])
  })

  it('takes a block string after `label`, and on a connection, as the label: neither makes a text shape', async () => {
    const drawn = await drawing(d2('a.label: |md **Bold** |', 'b: { label: |md', '  Two', '  lines', '| }', 'a -> b: |md sends |', '(a -> b)[0].label: ||md sends | more ||'))
    expect(drawn.shapes).toEqual([{ kind: 'box', label: '**Bold**' }, { kind: 'box', label: 'Two\nlines' }])
    expect(drawn.connectors).toMatchObject([{ label: 'sends | more' }])
    expect(drawn.leftOut).toEqual({})
  })

  it('reads a block with no tag and one with no text, whose shape keeps its key', async () => {
    const drawn = await drawing(d2('a: | plain words |', 'b: |md|', 'c: |md', '|'))
    expect(drawn.shapes).toEqual([{ kind: 'text', label: 'plain words' }, { kind: 'text', label: 'b' }, { kind: 'text', label: 'c' }])
  })

  it('reads a fence of as many signs as a fence may have, and takes of a block no more than a label keeps', async () => {
    const fence = '|'.repeat(D2_LIMITS.fence)
    const drawn = await drawing(d2(`a: ${fence}md longest ${fence}`, `b: |md ${'x'.repeat(3 * IMPORT_LIMITS.labelCharacters)} |`))
    expect(drawn.shapes[0]).toEqual({ kind: 'text', label: 'longest' })
    expect(drawn.shapes[1]?.label).toBe('x'.repeat(IMPORT_LIMITS.labelCharacters))
  })

  it('makes one line of its table, and no shape, of a block string inside a table', async () => {
    const drawn = await drawing(d2('t: { shape: sql_table; note: |md', '  a row', '  on two lines', '| }'))
    expect(drawn.shapes).toEqual([{ kind: 'box', label: 't\nnote: a row on two lines' }])
    expect(drawn.leftOut).toEqual({})
  })
})

describe('the walk of a D2 text: what is not opened', () => {
  it('refuses a file of a byte too many before it is read, and bytes that are no UTF-8', async () => {
    expect(await readBytes(new Uint8Array(D2_LIMITS.fileBytes + 1))).toEqual({ refused: { kind: 'tooLarge' } })
    expect(await readBytes(new Uint8Array([0x61, 0xff, 0xfe]))).toEqual({ refused: { kind: 'notText' } })
    expect(await readBytes(new Uint8Array([0xff, 0xfe, 0x61, 0x00]))).toEqual({ refused: { kind: 'notText' } })
    expect(await readBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...bytesOf('a -> b')]))).toMatchObject({ counts: { shapes: 2, connectors: 1 } })
  })

  it('refuses one shape too many, and one connector too many in a chain, with the true counts', async () => {
    const most = IMPORT_LIMITS.laidOfEach
    const keys = (count: number): string[] => Array.from({ length: count }, (_, nth) => `k${nth}`)
    expect((await drawing(keys(most).join(';'))).shapes).toHaveLength(most)
    expect(await refusal(keys(most + 1).join(';'))).toEqual({ kind: 'tooMany', shapes: most + 1, connectors: 0, most })
    expect((await drawing(keys(most).join(' -> '))).connectors).toHaveLength(most - 1)
    expect(await refusal(`${keys(most).join(' -> ')} -> k0 -> k1`)).toEqual({ kind: 'tooMany', shapes: most, connectors: most + 1, most })
  })

  it('keeps the first rows of a long table as its lines, counts the others, and still ends a connector to a late row on the table', async () => {
    const all = IMPORT_LIMITS.laidOfEach + 5
    const kept = PLANTUML_LIMITS.memberLines
    const rows = Array.from({ length: all }, (_, nth) => `r${nth}: int`)
    const drawn = await drawing(`t: { ${rows.join(';')}; shape: sql_table }; a -> t.r900`)
    expect(labels(drawn)).toEqual([['t', ...rows.slice(0, kept)].join('\n'), 'a'])
    expect(drawn.connectors).toMatchObject([{ from: { shape: 1 }, to: { shape: 0 } }])
    expect(drawn.leftOut).toEqual({ rows: all - kept })
  })

  it.each([
    ['nothing at all', ''],
    ['comments alone', '# nothing\n"""\na -> b\n"""'],
    ['looks alone', 'direction: right\nvars: { a: b }\nstyle.fill: red'],
    ['a shape that was taken away', 'a: null'],
  ])('refuses a text with nothing drawn: %s', async (_, text) => {
    expect(await refusal(text)).toEqual({ kind: 'nothingDrawn' })
  })

  it.each([
    ['a brace that never closes', 'a: { b'],
    ['a brace too many', 'a: { b } }'],
    ['a quote that never closes on its line', 'a: "b\nc"'],
    ['a comment that never closes', 'a\n"""\nb'],
    ['a block string that never closes', 'a: |md b'],
    ['a fence that is longer than fences are', `a: ${'|'.repeat(D2_LIMITS.fence + 1)} b ${'|'.repeat(D2_LIMITS.fence + 1)}`],
    ['a list that never closes', 'a: [b; c'],
    ['a named connection whose bracket never closes', '(a -> b[0]: x'],
  ])('refuses a damaged text: %s', async (_, text) => {
    expect(await refusal(text)).toEqual({ kind: 'damaged' })
  })

  it('refuses a text with a sign in a key or a value that no text holds', async () => {
    expect(await refusal(`a${String.fromCodePoint(0)}b -> c`)).toEqual({ kind: 'notThis' })
    expect(await refusal(`a: "b${String.fromCodePoint(7)}"`)).toEqual({ kind: 'notThis' })
    expect(labels(await drawing('a\t-> b\r\nc'))).toEqual(['a', 'b', 'c'])
  })
})
