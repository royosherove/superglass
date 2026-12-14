import { describe, expect, it } from 'vitest'
import { HOME_LOOP_COLORS, homeLoopsOf } from '../model/homeLoop'
import { NAME } from '../name.mjs'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { clone, expectSound, FULL, full, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/** What a file may say of loops (the key `loops` of a diagram), and what the reader does with everything else. */

const [FIRST, SECOND] = HOME_LOOP_COLORS
const read = (loops: unknown, extra: Raw = {}) => expectSound(handwritten({ loops, ...extra }))
/** The reader's sentences that are about loops. */
const said = (warnings: readonly string[]) => warnings.filter((warning) => /loop/i.test(warning))

describe('loops in a file', () => {
  it('a file with loops reads back the same and needs no repair', () => {
    expect(Object.keys(FULL.loops ?? {})).toHaveLength(1)
    expect(Object.keys(FULL.diagrams.g_inside.loops ?? {})).toHaveLength(1)
    const { doc, warnings, repairs } = expectSound(full())
    expect(warnings).toEqual([])
    expect(repairs).toBe(0)
    expect(doc.loops).toEqual(FULL.loops)
    expect(doc.diagrams?.g_inside.loops).toEqual(FULL.diagrams.g_inside.loops)
    const text = serializeDocument(doc)
    expect(JSON.parse(text).version).toBe(1)
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  })

  it('a loop from a shape to a zone, from a zone to a shape and between two zones reads with no sentence and is written back to the byte', () => {
    const zone = (label: string, x: number): Raw => ({ layerId: 'l_1', kind: 'zone', label, position: { x, z: 400 } })
    const { doc, warnings } = read(
      { h1: { home: 'a', end: 'team', color: FIRST }, h2: { home: 'team', end: 'b', color: FIRST }, h3: { home: 'team', end: 'guests', color: SECOND } },
      { nodes: { ...(handwritten().nodes as Raw), team: zone('Team', 0), guests: zone('Guests', 900) } },
    )
    expect(said(warnings)).toEqual([])
    expect(homeLoopsOf(doc).map(({ home, end }) => `${home}>${end}`)).toEqual(['a>team', 'team>b', 'team>guests'])
    const text = serializeDocument(doc)
    expect(serializeDocument(parseDocument(JSON.parse(text)).doc)).toBe(text)
  })

  it('a loop is written on one line, under its id, right after the connectors', () => {
    const { doc } = read({ h1: { home: 'a', end: 'b', color: FIRST }, h2: { home: 'b', end: 'a', color: SECOND } })
    expect(serializeDocument(doc)).toContain(
      `  "edges": {},\n  "loops": {\n    "h1": { "id": "h1", "home": "a", "end": "b", "color": "${FIRST}" },\n    "h2": { "id": "h2", "home": "b", "end": "a", "color": "${SECOND}" }\n  }`,
    )
  })

  it('a drawing without loops reads with no warning and writes the file it wrote before', () => {
    const { doc, warnings } = expectSound(handwritten())
    expect(said(warnings)).toEqual([])
    expect('loops' in doc).toBe(false)
    const text = serializeDocument(doc)
    expect(text).not.toContain('loops')
    // However a drawing in memory says that it has none, its file is the same to the byte.
    expect(serializeDocument({ ...doc, loops: undefined })).toBe(text)
    expect(serializeDocument({ ...doc, loops: {} })).toBe(text)
  })

  it('a loop that is nothing at all in memory is not written, and the drawing still saves', () => {
    const { doc } = read({ h1: { home: 'a', end: 'b', color: FIRST } })
    const loops = { h0: null, ...doc.loops } as unknown as typeof doc.loops
    expect(serializeDocument({ ...doc, loops })).toBe(serializeDocument(doc))
  })

  it('a loop whose shape was removed since is not written, and the file reads back with no repair', () => {
    const { doc } = read({ h1: { home: 'a', end: 'b', color: FIRST }, h2: { home: 'c', end: 'a', color: SECOND } }, {
      nodes: { ...(handwritten().nodes as Raw), c: { layerId: 'l_1', kind: 'box', label: 'C', position: { x: 600, z: 0 } } },
    })
    const { c: _removed, ...nodes } = doc.nodes
    const text = serializeDocument({ ...doc, nodes })
    expect(Object.keys(JSON.parse(text).loops)).toEqual(['h1'])
    expect(parseDocument(JSON.parse(text)).warnings).toEqual([])
    // With its last loop gone the file says nothing of loops.
    const { a: _gone, ...rest } = nodes
    expect(serializeDocument({ ...doc, nodes: rest })).not.toContain('"loops"')
  })

  it('a diagram inside a shape keeps its own loops, and its sentences say which diagram', () => {
    const input = full()
    const inner = (input.diagrams as Raw).g_inside as Raw
    inner.loops = { ...clone(FULL.diagrams.g_inside.loops), h_lost: { home: 'n_a', end: 'n_b', color: FIRST } }
    const { doc, warnings } = expectSound(input)
    // "n_b" is a shape of the main diagram and none of this one.
    expect(warnings).toEqual(['Loop "h_lost" in diagram "g_inside" was removed: its end is not a shape in the same diagram.'])
    expect(doc.diagrams?.g_inside.loops).toEqual(FULL.diagrams.g_inside.loops)
    expect(doc.loops).toEqual(FULL.loops)
    expect(doc.diagrams?.g_shared).not.toHaveProperty('loops')
  })
})

describe('what the reader does with a loop that breaks a rule', () => {
  it('a loop whose home or end is no shape is removed with one sentence', () => {
    const { doc, warnings } = read({
      h1: { home: 'gone', end: 'b', color: FIRST },
      h2: { home: 'a', end: 12, color: FIRST },
      h3: { end: 'b', color: FIRST },
      h4: { home: 'a', end: 'b', color: FIRST },
    })
    expect(said(warnings)).toEqual([
      'Loop "h1" was removed: its home is not a shape in the same diagram.',
      'Loop "h2" was removed: its end is not a shape in the same diagram.',
      'Loop "h3" was removed: its home is not a shape in the same diagram.',
    ])
    expect(homeLoopsOf(doc).map((loop) => loop.id)).toEqual(['h4'])
  })

  it('a loop from a shape to itself is removed and told where such a connector is kept', () => {
    const { doc, warnings } = read({ h1: { home: 'a', end: 'a', color: FIRST } })
    expect(said(warnings)).toEqual(['Loop "h1" was removed: its home and its end are the same shape; a connector from a shape to itself belongs under "edges".'])
    expect('loops' in doc).toBe(false)
  })

  it('the second loop of one home and end is removed; a loop back the other way stays', () => {
    const { doc, warnings } = read({
      h1: { home: 'a', end: 'b', color: FIRST },
      h2: { home: 'a', end: 'b', color: SECOND },
      h3: { home: 'b', end: 'a', color: SECOND },
    })
    expect(said(warnings)).toEqual(['Loop "h2" was removed: there is already a loop from this home to this end ("h1").'])
    expect(homeLoopsOf(doc).map((loop) => loop.id)).toEqual(['h1', 'h3'])
  })

  it('a colour that is none takes the next free one at its home', () => {
    const { doc, warnings } = read({
      h1: { home: 'a', end: 'b', color: FIRST },
      h2: { home: 'b', end: 'a', color: 'auto' },
      h3: { home: 'a', end: 'c', color: 12 },
    }, { nodes: { ...(handwritten().nodes as Raw), c: { layerId: 'l_1', kind: 'box', label: 'C', position: { x: 600, z: 0 } } } })
    expect(said(warnings)).toEqual([
      `Loop "h2": "color" was "auto", not a colour like "#3d6dff"; used "${SECOND}".`,
      `Loop "h3": "color" was 12, not a colour like "#3d6dff"; used "${HOME_LOOP_COLORS[2]}".`,
    ])
    expect(homeLoopsOf(doc).map((loop) => loop.color)).toEqual([FIRST, SECOND, HOME_LOOP_COLORS[2]])
  })

  it('a loop that says no colour is filled in, and a colour with blanks round it loses them', () => {
    const { doc, warnings } = read({ h1: { home: 'a', end: 'b' }, h2: { home: 'b', end: 'a', color: ' #ABC ' } })
    expect(said(warnings)).toEqual(['Loop "h1": filled in the missing "color".', 'Loop "h2": "color" had spaces around it, which were removed.'])
    expect(homeLoopsOf(doc).map((loop) => loop.color)).toEqual([FIRST, '#ABC'])
  })

  it('ids are settled as a connector\'s are: a list is read, an unsafe key is ignored, an unknown property is said once', () => {
    const asList = read([{ home: 'a', end: 'b', color: FIRST, width: 3 }])
    expect(said(asList.warnings)).toEqual([
      'Loops were stored as a list instead of by id; converted.',
      'A loop had no id; named it "h_1".',
      'Ignored the unknown property "width" on a loop.',
    ])
    expect(homeLoopsOf(asList.doc)).toEqual([{ id: 'h_1', home: 'a', end: 'b', color: FIRST }])
    const unsafe = read(JSON.parse(`{ "__proto__": { "home": "a", "end": "b", "color": "${FIRST}" } }`))
    expect(said(unsafe.warnings)).toEqual(['Ignored the unsafe key "__proto__" in "loops".'])
    expect('loops' in unsafe.doc).toBe(false)
    expect(said(read('many').warnings)).toEqual(['"loops" was "many", not a collection of loops; ignored.'])
  })

  it(`more than ${LIMITS.loops.toLocaleString('en-US')} loops: the first are kept`, () => {
    // Forty-six shapes have 2,070 pairs in order: one loop more than the limit, each from a home to an end of its own.
    const ids = Array.from({ length: 46 }, (_, at) => `s${at}`)
    const nodes = Object.fromEntries(ids.map((id, at) => [id, { layerId: 'l_1', kind: 'box', label: id, position: { x: at * 200, z: 0 } }]))
    const pairs = ids.flatMap((home) => ids.filter((end) => end !== home).map((end) => ({ home, end, color: FIRST }))).slice(0, LIMITS.loops + 1)
    const { doc, warnings } = read(Object.fromEntries(pairs.map((pair, at) => [`h${at}`, pair])), { nodes })
    expect(pairs).toHaveLength(LIMITS.loops + 1)
    expect(said(warnings)).toEqual([`There were 2,001 loops, more than the 2,000 ${NAME.display} keeps in one diagram; kept the first 2,000.`])
    expect(homeLoopsOf(doc)).toHaveLength(LIMITS.loops)
    expect(homeLoopsOf(doc).at(-1)?.id).toBe(`h${LIMITS.loops - 1}`)
  })
})
