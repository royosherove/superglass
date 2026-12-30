import { describe, expect, it } from 'vitest'
import { diagramAsDocument, newSubDiagram } from '../model/diagrams'
import { markStartView } from '../model/startView'
import type { ArchDocument, CameraPose } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { useDoc } from '../store/docStore'
import { at, clone, expectSound, FULL, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * A saved view and a diagram inside a shape keep a property that this build does not know, by the one rule that
 * `validate.keptLook.test.ts` holds for every object that keeps one. Held here: a drawing that says no such
 * property is the file it always was; a property that the reader knows is never kept with a value it cannot use;
 * a name or a value that no file may carry is left out and said; and what a diagram inside keeps stays on its own
 * entry.
 */

type Path = (string | number)[]

const CAMERA: CameraPose = { position: [60, 520, 380], target: [60, 0, 0], projection: 'perspective', zoom: 1 }

/** A saved view as a file writes it, with these words after its camera. */
const viewOf = (id: string, name: string, words: Raw = {}): Raw => ({ id, name, pose: clone(CAMERA), ...words })

/** A drawing written by hand: a harbour with one saved view, and a diagram inside its crane with a view of its own. */
function harbour(): Raw {
  return handwritten({
    name: 'Harbour',
    nodes: {
      crane: { layerId: 'l_1', kind: 'roundedBox', label: 'Crane', position: { x: 0, z: 0 }, explodesTo: 'g_crane' },
      quay: { layerId: 'l_1', kind: 'cylinder', label: 'Quay', position: { x: 300, z: 0 } },
    },
    views: [viewOf('v_pier', 'Pier')],
    diagrams: {
      g_crane: {
        id: 'g_crane',
        name: 'Inside the crane',
        layers: [{ id: 'l_1', name: 'Layer 1', visible: true, locked: false, color: '#5b8cff' }],
        groundLayerId: 'l_1',
        nodes: { winch: { layerId: 'l_1', kind: 'roundedBox', label: 'Winch', position: { x: 0, z: 0 } } },
        edges: {},
        views: [viewOf('v_cab', 'Cab')],
      },
    },
  })
}

/** The harbour as this build writes it: a file that reads with nothing to say. */
const SOUND = serializeDocument(parseDocument(harbour()).doc)
const sound = (): Raw => JSON.parse(SOUND) as Raw

const PIER: Path = ['views', 0]
const CRANE: Path = ['diagrams', 'g_crane']
const CAB: Path = [...CRANE, 'views', 0]

/** Each object of the harbour that keeps such a property here, with the words that begin it in the text of a file. */
const PLACES: { place: string; noun: string; path: Path; opening: string }[] = [
  { place: 'a saved view of the main diagram', noun: 'a saved view', path: PIER, opening: '"id":"v_pier",' },
  { place: 'a saved view of a diagram inside', noun: 'a saved view', path: CAB, opening: '"id":"v_cab",' },
  { place: 'a diagram inside a shape', noun: 'a diagram inside a shape', path: CRANE, opening: '"id":"g_crane",' },
]

/** The text of the harbour with `words` written into it, as text, right after `opening`. */
function textWith(opening: string, words: string): string {
  const text = JSON.stringify(sound())
  expect(text.split(opening)).toHaveLength(2)
  return text.replace(opening, `${opening}${words},`)
}

const ignored = (name: string, noun: string): string => `Ignored the unknown property "${name}" on ${noun}.`

/** What a saved view and a diagram inside a shape are written with by a build that keeps nothing on them. */
const VIEW_WORDS = ['id', 'name', 'pose', 'start', 'slowTurn']
const INSIDE_WORDS = ['id', 'name', 'background', 'layers', 'groundLayerId', 'views', 'nodes', 'edges', 'loops', 'sankeys', 'copyOf', 'copyPhase', 'copyLevel', 'copyPrint', 'copyLive']

/** The words of every saved view and of every diagram inside that a written file holds past those two lists. */
function wordsPast(file: Raw): string[] {
  const inside = Object.values((file.diagrams ?? {}) as Record<string, Raw>)
  const views = [file, ...inside].flatMap((content) => content.views as Raw[])
  return [...views.flatMap((view) => Object.keys(view).filter((word) => !VIEW_WORDS.includes(word))), ...inside.flatMap((diagram) => Object.keys(diagram).filter((word) => !INSIDE_WORDS.includes(word)))]
}

const DRAWINGS: [name: string, drawing: () => ArchDocument][] = [
  ...SAMPLES.map(({ id }): [string, () => ArchDocument] => [`the example ${id}`, () => loadSample(id) as ArchDocument]),
  ['the test document that leaves nothing out', () => parseDocument(clone(FULL)).doc],
]

describe('a drawing that says no property of its own on a saved view or on a diagram inside', () => {
  it.each(DRAWINGS)('%s: is written with the known words alone, reads with nothing said and nothing kept there, and is written again to the letter', (_name, drawing) => {
    const text = serializeDocument(drawing())
    expect(wordsPast(JSON.parse(text) as Raw)).toEqual([])
    const read = parseDocument(text)
    expect([read.warnings, read.repairs, read.kept]).toEqual([[], 0, []])
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it('a diagram inside made new and a view made by the mark of the start view are written with the known words alone', () => {
    const doc = parseDocument(sound()).doc
    const made = newSubDiagram('Inside the quay', 'g_quay')
    doc.nodes.quay.explodesTo = made.id
    doc.diagrams = { ...doc.diagrams, [made.id]: made }
    markStartView(doc.views, CAMERA)
    markStartView(made.views, CAMERA)
    const file = JSON.parse(serializeDocument(doc)) as Raw
    expect(wordsPast(file)).toEqual([])
    expect(Object.keys(at(file, 'diagrams', 'g_quay'))).toEqual(['id', 'name', 'layers', 'groundLayerId', 'views', 'nodes', 'edges'])
    expect(Object.keys(at(file, 'diagrams', 'g_quay', 'views', 0))).toEqual(['id', 'name', 'pose', 'start'])
    expect(Object.keys(at(file, 'views', 1))).toEqual(['id', 'name', 'pose', 'start'])
  })
})

describe('a property that the reader knows, with a value it cannot use', () => {
  const inCrane = ' in diagram "g_crane"'
  const WRONG: [what: string, path: Path, word: string, value: unknown, said: string[]][] = [
    ['the mark of the start view as a text', PIER, 'start', 'yes', ['Saved view "v_pier": "start" was "yes", not true or false; ignored.']],
    ['the mark of the start view as a text, inside', CAB, 'start', 'yes', [`Saved view "v_cab"${inCrane}: "start" was "yes", not true or false; ignored.`]],
    ['a slow turn as a text', PIER, 'slowTurn', 'slowly', ['Saved view "v_pier": "slowTurn" was "slowly", not true or false; ignored.']],
    ['a slow turn as a text, inside', CAB, 'slowTurn', 'slowly', [`Saved view "v_cab"${inCrane}: "slowTurn" was "slowly", not true or false; ignored.`]],
    ['the name of a view as a number', PIER, 'name', 7, ['Saved view "v_pier": "name" was 7, read as text.']],
    ['the name of a view as a number, inside', CAB, 'name', 7, [`Saved view "v_cab"${inCrane}: "name" was 7, read as text.`]],
    ['the name of a diagram inside as a number', CRANE, 'name', 7, ['Diagram "g_crane": "name" was 7, read as text.']],
    [
      'the layers of a diagram inside as a text',
      CRANE,
      'layers',
      'none',
      [
        `"layers"${inCrane} was "none", not a collection of layers; ignored.`,
        'Diagram "g_crane" had no usable layers; added one.',
        'Diagram "g_crane": the ground layer "l_1" does not exist; used the bottom layer.',
        `Shape "winch"${inCrane}: the layer "l_1" does not exist; moved it to the ground layer.`,
      ],
    ],
    ['a ground layer that names no layer', CRANE, 'groundLayerId', 'l_nowhere', ['Diagram "g_crane": the ground layer "l_nowhere" does not exist; used the bottom layer.']],
    ['the views of a diagram inside as a number', CRANE, 'views', 7, [`"views"${inCrane} was 7, not a collection of saved views; ignored.`]],
    ['the loops of a diagram inside as a number', CRANE, 'loops', 7, [`"loops"${inCrane} was 7, not a collection of loops; ignored.`]],
    ['the Sankeys of a diagram inside as a number', CRANE, 'sankeys', 7, [`"sankeys"${inCrane} was 7, not a collection of Sankeys; ignored.`]],
  ]

  it.each(WRONG)('is repaired and said as ever, and is never among the kept: %s', (_what, path, word, value, said) => {
    const file = sound()
    at(file, ...path)[word] = value
    const read = expectSound(file)
    expect([read.warnings, read.repairs, read.kept]).toEqual([said, said.length, []])
    expect(at(read.doc, ...path)[word]).not.toBe(value)
  })

  it.each([
    [PIER, 'Saved view "v_pier" was removed: its camera position is not usable.'],
    [CAB, `Saved view "v_cab"${inCrane} was removed: its camera position is not usable.`],
  ])('a view whose camera cannot be used is removed, and nothing of it stays: %j', (path, said) => {
    const file = sound()
    Object.assign(at(file, ...path), { pose: 'none', tilt: 30 })
    const read = expectSound(file)
    expect([read.warnings, read.repairs, read.kept]).toEqual([[said], 1, []])
    expect(at(read.doc, ...path.slice(0, -1))).toEqual([])
    expect(JSON.stringify(read.doc)).not.toContain('tilt')
  })
})

describe.each(PLACES)('in the text of a file, on $place', ({ noun, path, opening }) => {
  it.each([['a number', '14'], ['an object', '{"tainted":true}']])('the name "__proto__" with %s is left out and said, and reaches no prototype', (_what, value) => {
    const before = Object.getOwnPropertyNames(Object.prototype)
    const read = parseDocument(textWith(opening, `"__proto__":${value}`))
    const built = at(read.doc, ...path)
    expect(Object.getPrototypeOf(built)).toBe(Object.prototype)
    expect(Object.keys(built)).not.toContain('__proto__')
    expect(Object.getOwnPropertyNames(Object.prototype)).toEqual(before)
    expect(({} as Raw).tainted).toBeUndefined()
    expect([read.warnings, read.kept]).toEqual([[ignored('__proto__', noun)], []])
  })

  it.each([
    ['that every object already answers to', 'hasOwnProperty', 'hasOwnProperty'],
    ['with a hyphen', 'tilt-angle', 'tilt-angle'],
    ['of 10,000 letters', 't'.repeat(10_000), `${'t'.repeat(40)}…`],
  ])('a name %s is left out and said', (_what, name, said) => {
    const read = expectSound(textWith(opening, `"${name}":14`))
    expect(Object.hasOwn(at(read.doc, ...path), name)).toBe(false)
    expect([read.warnings, read.kept]).toEqual([[ignored(said, noun)], []])
  })

  it('a number that is not finite is left out and said', () => {
    const read = expectSound(textWith(opening, '"tilt":1e999'))
    expect(at(read.doc, ...path)).not.toHaveProperty('tilt')
    expect([read.warnings, read.kept]).toEqual([[ignored('tilt', noun)], []])
  })

  it('minus nought is read as nought, and written so', () => {
    const read = expectSound(textWith(opening, '"tilt":-0'))
    expect(Object.is(at(read.doc, ...path).tilt, 0)).toBe(true)
    expect(Object.is(at(JSON.parse(serializeDocument(read.doc)), ...path).tilt, 0)).toBe(true)
    expect(read.warnings).toEqual([])
  })

  it('of 100,000 names nobody knows the first of the file stay, as many as one object keeps, and each of the rest is counted', () => {
    const names = Array.from({ length: 100_000 }, (_, i) => `w${String(i).padStart(5, '0')}`)
    const first = names.slice(0, LIMITS.keptProperties)
    const read = parseDocument(textWith(opening, names.map((name, i) => `"${name}":${i}`).join(',')))
    const mine = (object: Raw): string[] => Object.keys(object).filter((word) => /^w\d{5}$/.test(word))
    expect(mine(at(read.doc, ...path))).toEqual(first)
    expect(read.kept).toEqual(first)
    expect(read.repairs).toBe(names.length - first.length)
    expect(read.warnings).toHaveLength(LIMITS.warnings)
    expect(read.warnings[0]).toBe(ignored(names[first.length], noun))
    expect(mine(at(JSON.parse(serializeDocument(read.doc)), ...path))).toEqual(first)
  })
})

describe('a diagram with as many saved views as it may hold', () => {
  it('keeps on each as many properties nobody knows as one object keeps, with nothing said', () => {
    const names = Array.from({ length: LIMITS.keptProperties }, (_, i) => `berth${i}`)
    const words = Object.fromEntries(names.map((name, i) => [name, i]))
    const file = sound()
    file.views = Array.from({ length: LIMITS.views }, (_, i) => viewOf(`v_${i}`, `Berth ${i}`, words))
    const read = expectSound(file)
    expect([read.warnings, read.repairs]).toEqual([[], 0])
    expect(read.kept).toEqual([...names].sort())
    const written = (JSON.parse(serializeDocument(read.doc)) as Raw).views as Raw[]
    expect(written).toHaveLength(LIMITS.views)
    for (const view of written) expect(Object.keys(view).slice(-names.length)).toEqual([...names].sort())
  })
})

describe('what a diagram inside a shape keeps under a name that the top of a drawing knows', () => {
  const TOP_WORDS = ['settings', 'diagrams', 'files', 'factory', 'phases', 'explanations', 'decisions', 'cover', 'format', 'version', 'trail', 'openDiagramId']
  const valueOf = (word: string): string | number => (word.length % 2 === 0 ? `of the crane ${word.length}` : word.length)

  /** The harbour whose diagram inside says each of those names with a plain value. */
  function saying(): Raw {
    const file = sound()
    for (const word of TOP_WORDS) at(file, ...CRANE)[word] = valueOf(word)
    return file
  }

  /** A drawing in memory without those names on the entry of the crane: what the harbour that says none of them must equal. */
  function withoutThem(doc: ArchDocument): ArchDocument {
    const entry = { ...at(doc, ...CRANE) }
    for (const word of TOP_WORDS) delete entry[word]
    return { ...doc, diagrams: { ...doc.diagrams, g_crane: entry as unknown as NonNullable<ArchDocument['diagrams']>[string] } }
  }

  /** The drawing as the store holds it after the diagram inside the crane was opened; `left`: and left again. */
  function onStage(doc: ArchDocument, left: boolean): ArchDocument {
    useDoc.getState().setDocument(doc)
    expect(useDoc.getState().enterDiagram('crane')).toBe(true)
    if (left) useDoc.getState().exitDiagram()
    return useDoc.getState().doc
  }

  const plain = (): ArchDocument => parseDocument(sound()).doc

  it('stays on the entry of that diagram alone after the reading, each with its value and with nothing said', () => {
    const read = expectSound(saying())
    expect([read.warnings, read.repairs]).toEqual([[], 0])
    expect(read.kept).toEqual([...TOP_WORDS].sort())
    for (const word of TOP_WORDS) expect(at(read.doc, ...CRANE)[word]).toBe(valueOf(word))
    expect(Object.keys(read.doc)).toEqual(Object.keys(plain()))
    expect(withoutThem(read.doc)).toEqual(plain())
  })

  it('stays there after that diagram is opened on the stage and left again', () => {
    const left = onStage(parseDocument(saying()).doc, true)
    const plainLeft = onStage(plain(), true)
    for (const word of TOP_WORDS) expect(at(left, ...CRANE)[word]).toBe(valueOf(word))
    expect(Object.keys(left)).toEqual(Object.keys(plainLeft))
    expect(withoutThem(left)).toEqual(plainLeft)
  })

  it('stays there in a file that is saved while that diagram is open, whose top is what it is without them', () => {
    const file = JSON.parse(serializeDocument(onStage(parseDocument(saying()).doc, false))) as Raw
    const plainFile = JSON.parse(serializeDocument(onStage(plain(), false))) as Raw
    const entry = at(file, ...CRANE)
    expect(Object.keys(entry).slice(-TOP_WORDS.length)).toEqual([...TOP_WORDS].sort())
    for (const word of TOP_WORDS) {
      expect(entry[word]).toBe(valueOf(word))
      delete entry[word]
    }
    expect(Object.keys(file)).toEqual(Object.keys(plainFile))
    expect(file).toEqual(plainFile)
  })

  it('is on the top of no drawing that shows that diagram as a drawing of its own', () => {
    const shown = diagramAsDocument(parseDocument(saying()).doc, 'g_crane') as ArchDocument
    const plainShown = diagramAsDocument(plain(), 'g_crane') as ArchDocument
    expect(Object.keys(shown)).toEqual(Object.keys(plainShown))
    expect(withoutThem(shown)).toEqual(plainShown)
  })
})

describe('a file written by hand with a plain word of its own on its saved views and on a diagram inside', () => {
  /** The harbour with a word on the view of the main diagram, two on the view inside the crane and one on the crane's diagram. */
  function remarked(): Raw {
    const file = sound()
    at(file, ...PIER).season = 'SEENVALUE winter'
    Object.assign(at(file, ...CAB), { season: 'SEENVALUE summer', Tilt: 31337 })
    at(file, ...CRANE).reviewed = true
    return file
  }

  it('opens as the drawing that it is without them, with nothing said; the reading names each word once, by name and never by value', () => {
    const read = expectSound(remarked())
    expect([read.warnings, read.repairs]).toEqual([[], 0])
    expect(read.kept).toEqual(['Tilt', 'reviewed', 'season'])
    expect(JSON.stringify(read.kept)).not.toMatch(/SEENVALUE|31337|true/)
    const drawn = clone(read.doc) as unknown as Raw
    delete at(drawn, ...PIER).season
    delete at(drawn, ...CAB).season
    delete at(drawn, ...CAB).Tilt
    delete at(drawn, ...CRANE).reviewed
    expect(drawn).toEqual(clone(parseDocument(sound()).doc))
  })

  it('is saved with them, each after the known words of its object', () => {
    const file = JSON.parse(serializeDocument(parseDocument(remarked()).doc)) as Raw
    expect(Object.entries(at(file, ...PIER)).slice(-1)).toEqual([['season', 'SEENVALUE winter']])
    expect(Object.entries(at(file, ...CAB)).slice(-2)).toEqual([['Tilt', 31337], ['season', 'SEENVALUE summer']])
    expect(Object.entries(at(file, ...CRANE)).slice(-1)).toEqual([['reviewed', true]])
  })

  it('is saved with them while the diagram inside is open on the stage', () => {
    useDoc.getState().setDocument(parseDocument(remarked()).doc)
    expect(useDoc.getState().enterDiagram('crane')).toBe(true)
    const file = JSON.parse(serializeDocument(useDoc.getState().doc)) as Raw
    expect(at(file, ...PIER).season).toBe('SEENVALUE winter')
    expect(at(file, ...CAB)).toMatchObject({ season: 'SEENVALUE summer', Tilt: 31337 })
    expect(at(file, ...CRANE).reviewed).toBe(true)
  })
})
