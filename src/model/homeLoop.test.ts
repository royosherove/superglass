import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { readFactory } from '../factory/engine'
import { random } from '../persistence/testing/documents'
import { sourcesOf } from '../testing/imports'
import { createDocument, createEdge, createNode } from './defaults'
import { contentOf, subDiagramsOf, trailOf } from './diagrams'
import {
  countHomeLoops,
  createHomeLoop,
  dropHomeLoops,
  HOME_LOOP_COLORS,
  homeLoopResponds,
  homeLoopsOf,
  nextHomeLoopColor,
  patchedHomeLoop,
  putHomeLoop,
  tallyHomeLoops,
  whyNoHomeLoop,
  withoutLostHomeLoops,
} from './homeLoop'
import { withLoopedDiagrams, withManyHomeLoops } from './testing/homeLoops'
import type { ArchDocument, Color, DiagramContent, HomeLoop, ID, SubDiagram } from './types'
import { LIMITS } from './validate'

/** Three shapes in a row, a to b to c by connectors, and no loop. */
function row(): ArchDocument {
  const doc = createDocument('Row')
  for (const [id, x] of [['a', 0], ['b', 300], ['c', 600]] as const) doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x, z: 0, label: id })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c' })
  return doc
}

const loop = (id: string, home: string, end: string, color = HOME_LOOP_COLORS[0]): HomeLoop => ({ id, home, end, color })

describe('the loops of a diagram', () => {
  it('are none where the diagram says none, and come in the order they were made', () => {
    const doc = row()
    expect(homeLoopsOf(doc)).toEqual([])
    expect(homeLoopsOf({ ...doc, loops: undefined })).toEqual([])
    putHomeLoop(doc, loop('h2', 'a', 'c'))
    putHomeLoop(doc, loop('h1', 'a', 'b'))
    expect(homeLoopsOf(doc).map((one) => one.id)).toEqual(['h2', 'h1'])
  })

  it('leave out a loop whose home or end is no shape of the diagram', () => {
    const doc = row()
    putHomeLoop(doc, loop('h1', 'a', 'b'))
    putHomeLoop(doc, loop('h2', 'a', 'gone'))
    putHomeLoop(doc, loop('h3', 'gone', 'c'))
    expect(homeLoopsOf(doc).map((one) => one.id)).toEqual(['h1'])
  })

  it('leave out what memory holds in a loop\'s place and is none: nothing at all, a home that is no text', () => {
    const doc = row()
    doc.nodes.undefined = { ...doc.nodes.a, id: 'undefined' }
    putHomeLoop(doc, loop('h1', 'a', 'b'))
    const none = { h0: null, ...doc.loops, h2: { id: 'h2', end: 'b', color: HOME_LOOP_COLORS[0] } } as unknown as ArchDocument['loops']
    expect(homeLoopsOf({ ...doc, loops: none }).map((one) => one.id)).toEqual(['h1'])
  })

  it('go with the content of their diagram, also when it has none', () => {
    const doc = row()
    putHomeLoop(doc, loop('h1', 'a', 'b'))
    const { loops: _none, ...bare } = row()
    // Laid over a diagram with a loop, the content of one without takes the loop away.
    expect(homeLoopsOf({ ...doc, ...contentOf(bare) })).toEqual([])
    expect(homeLoopsOf({ ...bare, ...contentOf(doc) })).toEqual([loop('h1', 'a', 'b')])
  })

  it('make the same run graph as the drawing without them', () => {
    const without = row()
    const withLoops = row()
    putHomeLoop(withLoops, loop('h1', 'c', 'a'))
    putHomeLoop(withLoops, loop('h2', 'a', 'c'))
    expect(readFactory(withLoops)).toEqual(readFactory(without))
    expect(Object.keys(withLoops.edges)).toEqual(Object.keys(without.edges))
  })
})

describe('a loop within the pointer\'s reach', () => {
  const never = () => false
  const always = () => true
  const h1 = loop('h1', 'a', 'b')
  /** The row with its shape b on a second layer. */
  function twoLayers(): ArchDocument {
    const doc = row()
    doc.layers.push({ ...doc.layers[0], id: 'upper', name: 'Upper' })
    doc.nodes.b.layerId = 'upper'
    return doc
  }
  const withLayers = (patch: (layers: ArchDocument['layers']) => void): ArchDocument => {
    const doc = twoLayers()
    patch(doc.layers)
    return doc
  }

  it('is there while both its shapes are on the stage, on shown layers that are in hand, and not both locked', () => {
    expect(homeLoopResponds(twoLayers(), h1, never, always)).toBe(true)
    expect(homeLoopResponds(withLayers((layers) => (layers[1].locked = true)), h1, never, always)).toBe(true)
  })

  it('a faint loop, a loop off the stage and a loop between two locked layers are not there', () => {
    expect(homeLoopResponds(withLayers((layers) => (layers[1].visible = false)), h1, never, always)).toBe(false)
    expect(homeLoopResponds(withLayers((layers) => layers.forEach((layer) => (layer.locked = true))), h1, never, always)).toBe(false)
    expect(homeLoopResponds(twoLayers(), h1, (layerId) => layerId === 'upper', always)).toBe(false)
    expect(homeLoopResponds(twoLayers(), h1, never, (shape) => shape !== 'a')).toBe(false)
    expect(homeLoopResponds(twoLayers(), loop('h9', 'a', 'gone'), never, always)).toBe(false)
  })
})

describe('the rules of a loop', () => {
  const doc = row()
  putHomeLoop(doc, loop('h1', 'a', 'b'))

  it('its home and its end are shapes of the diagram', () => {
    expect(whyNoHomeLoop(doc, 'gone', 'b')).toEqual({ why: 'noHome' })
    expect(whyNoHomeLoop(doc, 'a', 'gone')).toEqual({ why: 'noEnd' })
    expect(whyNoHomeLoop(doc, 'toString', 'b')).toEqual({ why: 'noHome' })
  })

  it('they are two shapes', () => {
    expect(whyNoHomeLoop(doc, 'a', 'a')).toEqual({ why: 'same' })
  })

  it('one loop runs from a home to an end; the loop back the other way is another loop', () => {
    expect(whyNoHomeLoop(doc, 'a', 'b')).toEqual({ why: 'taken', by: 'h1' })
    expect(whyNoHomeLoop(doc, 'b', 'a')).toBeNull()
    expect(whyNoHomeLoop(doc, 'a', 'c')).toBeNull()
  })
})

describe('the colour of a new loop', () => {
  it('is the first of the six that no loop at the shape wears, whichever end of the loop the shape is', () => {
    const doc = row()
    expect(nextHomeLoopColor(doc, 'a')).toBe(HOME_LOOP_COLORS[0])
    putHomeLoop(doc, loop('h1', 'a', 'b', HOME_LOOP_COLORS[0]))
    putHomeLoop(doc, loop('h2', 'c', 'a', HOME_LOOP_COLORS[2].toUpperCase()))
    expect(nextHomeLoopColor(doc, 'a')).toBe(HOME_LOOP_COLORS[1])
    expect(nextHomeLoopColor(doc, 'b')).toBe(HOME_LOOP_COLORS[1])
    expect(nextHomeLoopColor(doc, 'c')).toBe(HOME_LOOP_COLORS[0])
  })

  it('goes round again once all six are worn', () => {
    const doc = row()
    HOME_LOOP_COLORS.forEach((color, at) => putHomeLoop(doc, loop(`h${at}`, at % 2 === 0 ? 'a' : 'b', at % 2 === 0 ? 'b' : 'a', color)))
    putHomeLoop(doc, loop('h6', 'a', 'c', HOME_LOOP_COLORS[0]))
    expect(nextHomeLoopColor(doc, 'a')).toBe(HOME_LOOP_COLORS[7 % HOME_LOOP_COLORS.length])
  })
})

describe('a tally of the loops of a diagram', () => {
  it('answers for a loop it is told of as the diagram does once the loop is in it', () => {
    const doc = row()
    const tally = tallyHomeLoops(doc)
    expect(tally.whyNot('a', 'b')).toBeNull()
    const added = loop('h1', 'a', 'b')
    tally.add(added)
    putHomeLoop(doc, added)
    expect(tally.whyNot('a', 'b')).toEqual({ why: 'taken', by: 'h1' })
    expect(tally.whyNot('a', 'b')).toEqual(whyNoHomeLoop(doc, 'a', 'b'))
    for (const shape of ['a', 'b', 'c']) expect(tally.nextColor(shape)).toBe(nextHomeLoopColor(doc, shape))
  })

  it('of two loops of one pair in memory names the first, and counts a loop from a shape to itself once', () => {
    const doc = row()
    putHomeLoop(doc, loop('h1', 'a', 'b'))
    putHomeLoop(doc, loop('h2', 'a', 'b'))
    expect(whyNoHomeLoop(doc, 'a', 'b')).toEqual({ why: 'taken', by: 'h1' })
    const itself = row()
    for (let at = 0; at < 7; at++) putHomeLoop(itself, loop(`h${at}`, 'c', 'c', HOME_LOOP_COLORS[at % HOME_LOOP_COLORS.length]))
    expect(nextHomeLoopColor(itself, 'c')).toBe(HOME_LOOP_COLORS[7 % HOME_LOOP_COLORS.length])
  })
})

/** The row with a loop from a to b and one from b to c. */
function looped(): ArchDocument {
  const doc = row()
  putHomeLoop(doc, loop('h1', 'a', 'b'))
  putHomeLoop(doc, loop('h2', 'b', 'c', HOME_LOOP_COLORS[1]))
  return doc
}

/** The diagram without one of its shapes, as an edit leaves it: nothing of the diagram that was given is changed. */
function without<T extends Pick<ArchDocument, 'nodes'>>(content: T, shape: ID): T {
  return { ...content, nodes: Object.fromEntries(Object.entries(content.nodes).filter(([id]) => id !== shape)) }
}

/** What memory holds as the loops of a diagram, by id: also a loop that no reader is handed. */
const held = (content: Pick<ArchDocument, 'loops'>) => Object.keys(content.loops ?? {})

describe('what memory holds in a loop\'s place', () => {
  it('a loop in memory whose colour is no text stops no question about loops', () => {
    for (const color of [undefined, null, 7]) {
      const doc = looped()
      putHomeLoop(doc, { ...loop('h3', 'c', 'a'), color: color as unknown as string })
      expect(whyNoHomeLoop(doc, 'a', 'c')).toBeNull()
      expect(whyNoHomeLoop(doc, 'c', 'a')).toEqual({ why: 'taken', by: 'h3' })
      expect(nextHomeLoopColor(doc, 'c')).toBe(HOME_LOOP_COLORS[0])
      expect(nextHomeLoopColor(doc, 'a')).toBe(HOME_LOOP_COLORS[1])
    }
  })
})

describe('a new loop and a changed one', () => {
  it('a new colour alone is taken: a loop does not stand in its own way', () => {
    const doc = looped()
    expect(whyNoHomeLoop(doc, 'a', 'b')).toEqual({ why: 'taken', by: 'h1' })
    expect(whyNoHomeLoop(doc, 'a', 'b', 'h1')).toBeNull()
    expect(patchedHomeLoop(doc, 'h1', { color: '#123456' })).toEqual(loop('h1', 'a', 'b', '#123456'))
    expect(whyNoHomeLoop(doc, 'b', 'c', 'h1')).toEqual({ why: 'taken', by: 'h2' })
    expect(patchedHomeLoop(doc, 'h1', { home: 'b', end: 'c' })).toBeNull()
  })

  it('a patch that changes nothing hands back the very loop, and one of no loop of the diagram hands back none', () => {
    const doc = looped()
    expect(patchedHomeLoop(doc, 'h1', { end: 'b', color: HOME_LOOP_COLORS[0] })).toBe(homeLoopsOf(doc)[0])
    expect(patchedHomeLoop(doc, 'h9', { color: '#123456' })).toBeNull()
  })

  it('a loop past the most a diagram or a document keeps is not made', () => {
    const room = withManyHomeLoops(row(), LIMITS.loops - 1)
    expect(whyNoHomeLoop(room, 'a', 'b')).toBeNull()
    const full = withManyHomeLoops(row(), LIMITS.loops)
    expect(whyNoHomeLoop(full, 'a', 'b')).toEqual({ why: 'full' })
    expect(createHomeLoop(full, { id: 'h1', home: 'a', end: 'b' })).toBeNull()

    const closed = (id: ID): SubDiagram => ({ id, name: id, ...contentOf(full) })
    const diagrams = Object.fromEntries(Array.from({ length: LIMITS.loopsInAll / LIMITS.loops }, (_, at) => [`g${at}`, closed(`g${at}`)]))
    const doc = { ...row(), diagrams }
    expect(whyNoHomeLoop(doc, 'a', 'b')).toBeNull()
    expect(whyNoHomeLoop(doc, 'a', 'b', undefined, doc)).toEqual({ why: 'full' })
    expect(createHomeLoop(doc, { id: 'h1', home: 'a', end: 'b' }, doc)).toBeNull()
  })

  it('a loop that is changed takes no new room in a diagram that is full', () => {
    const full = withManyHomeLoops(row(), LIMITS.loops)
    expect(patchedHomeLoop(full, 'm0', { color: '#123456' })?.color).toBe('#123456')
  })

  it('keeps a colour as a file would: as written, without the blanks round it, and makes no loop of what is no colour', () => {
    const doc = row()
    expect(createHomeLoop(doc, { id: 'h1', home: 'a', end: 'b', color: ' #ABC ' })?.color).toBe('#ABC')
    expect(createHomeLoop(doc, { id: 'h1', home: 'a', end: 'b', color: 'red' })).toBeNull()
    expect(createHomeLoop(doc, { id: 'h1', home: 'a', end: 'b' })?.color).toBe(HOME_LOOP_COLORS[0])
    const made = looped()
    expect(patchedHomeLoop(made, 'h1', { color: '\t#0f0\n' })?.color).toBe('#0f0')
    expect(patchedHomeLoop(made, 'h1', { color: 'auto' })).toBeNull()
  })
})

describe('a loop whose shape is gone', () => {
  it('taking a loop out leaves the others in their order, and the last one takes the key with it: never an empty record', () => {
    const doc = looped()
    dropHomeLoops(doc, ['h1', 'h9'])
    expect(held(doc)).toEqual(['h2'])
    dropHomeLoops(doc, ['h2'])
    expect('loops' in doc).toBe(false)
  })

  it('goes with its home or its end, and a loop whose two shapes are there is the very loop it was', () => {
    const prev = looped()
    const next = withoutLostHomeLoops(prev, without(prev, 'a'))
    expect(held(next)).toEqual(['h2'])
    expect(next.loops?.h2).toBe(prev.loops?.h2)
    expect(held(prev)).toEqual(['h1', 'h2'])
    expect(held(withoutLostHomeLoops(prev, without(prev, 'c')))).toEqual(['h1'])
  })

  it('a zone that goes takes its loops with it: the loops between the shapes that stay are the very loops they were', () => {
    const prev = looped()
    prev.nodes.z = createNode({ id: 'z', layerId: prev.layers[0].id, kind: 'zone', x: 300, z: 400, label: 'z' })
    putHomeLoop(prev, loop('h3', 'a', 'z', HOME_LOOP_COLORS[1]))
    putHomeLoop(prev, loop('h4', 'z', 'c'))
    const next = withoutLostHomeLoops(prev, without(prev, 'z'))
    expect(held(next)).toEqual(['h1', 'h2'])
    expect(next.loops?.h1).toBe(prev.loops?.h1)
    expect(Object.keys(next.nodes)).toEqual(['a', 'b', 'c'])
  })

  it('the last loop that goes takes the key with it: never an empty record', () => {
    const prev = looped()
    const next = withoutLostHomeLoops(prev, without(prev, 'b'))
    expect('loops' in next).toBe(false)
  })

  it('a loop that came with no shape to it goes too, and so does what memory holds in a loop\'s place and is none', () => {
    const prev = looped()
    const next = { ...prev, loops: { ...prev.loops, h3: loop('h3', 'a', 'gone'), h4: null as unknown as HomeLoop } }
    expect(held(withoutLostHomeLoops(prev, next))).toEqual(['h1', 'h2'])
  })

  it('a loop in a closed diagram goes when its shape goes, and so does one in a diagram above the open one', () => {
    const inside: SubDiagram = { id: 'g', name: 'Inside', ...contentOf(looped()) }
    const prev = { ...row(), diagrams: { g: inside, k: { ...inside, id: 'k' } } }
    const next = withoutLostHomeLoops(prev, { ...prev, diagrams: { ...prev.diagrams, g: without(inside, 'a') } })
    expect(held(subDiagramsOf(next).g)).toEqual(['h2'])
    expect(subDiagramsOf(next).k).toBe(prev.diagrams.k)

    const above = { ...row(), openDiagramId: 'g', trail: [{ ...contentOf(looped()), diagramId: null, viaNodeId: 'a' }] }
    const left = withoutLostHomeLoops(above, { ...above, trail: [without(above.trail[0], 'c')] })
    expect(held(trailOf(left)[0])).toEqual(['h1'])
  })

  it('a diagram that holds loops and no record of shapes loses them, and nothing throws', () => {
    const { nodes: _, ...bare } = contentOf(looped())
    const shapeless = bare as unknown as SubDiagram
    expect(homeLoopsOf(shapeless)).toEqual([])
    const prev = row()
    const laid = withoutLostHomeLoops(prev, { ...prev, diagrams: { g: { ...shapeless, id: 'g', name: 'Inside' } } })
    expect('loops' in subDiagramsOf(laid).g).toBe(false)
    const again = withoutLostHomeLoops(laid, { ...laid, diagrams: { g: { ...subDiagramsOf(laid).g, loops: { h1: loop('h1', 'a', 'b') } } } })
    expect('loops' in subDiagramsOf(again).g).toBe(false)
  })

  it('nothing is copied when no loop is lost', () => {
    const bare = row()
    const gone = without(bare, 'a')
    expect(withoutLostHomeLoops(bare, gone)).toBe(gone)

    const prev = looped()
    const moved = { ...prev, nodes: { ...prev.nodes, a: { ...prev.nodes.a, x: 40 } } }
    expect(withoutLostHomeLoops(prev, moved)).toBe(moved)
    const renamed = { ...prev, name: 'Another name' }
    expect(withoutLostHomeLoops(prev, renamed)).toBe(renamed)

    const inside: SubDiagram = { id: 'g', name: 'Inside', ...contentOf(looped()) }
    const outer = { ...row(), diagrams: { g: inside } }
    const edited = without(outer, 'c')
    expect(withoutLostHomeLoops(outer, edited)).toBe(edited)
  })
})

describe('the key of the file', () => {
  it('is read as a property only in src/model and in the fixtures of tests: everything else asks model/homeLoop.ts', () => {
    // So are the two keys of the points that bend a loop: whoever needs them asks `homeLoopBends`.
    const reads = /\.loops\b|\[['"]loops['"]\]|\.(out|back)Bends\b/
    const outside = ['src', 'server', 'cli', 'mcp', 'e2e'].flatMap(sourcesOf).filter((file) => !file.startsWith('src/model/') && !file.includes('/testing/'))
    expect(outside.length).toBeGreaterThan(1000)
    expect(outside.filter((file) => reads.test(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')))).toEqual([])
  })
})

describe('the loops of a document counted once, for whoever adds many', () => {
  /** How often the loops of a diagram of the document were listed since this call: the open diagram and the ones inside. */
  function listingsOf(doc: ArchDocument): () => number {
    let listed = 0
    const counted = (loops: ArchDocument['loops']) => new Proxy(loops ?? {}, { ownKeys: (target) => (listed++, Reflect.ownKeys(target)) })
    doc.loops = counted(doc.loops)
    for (const inside of Object.values(subDiagramsOf(doc))) inside.loops = counted(inside.loops)
    return () => listed
  }

  /** The row with 26 more shapes and 40 loops among them. */
  function some(): ArchDocument {
    const doc = withManyHomeLoops(row(), 650)
    dropHomeLoops(doc, held(doc).slice(40))
    return doc
  }

  /** A document of two such diagrams: the open one and `g0` inside it. */
  const twoDiagrams = (): ArchDocument => ({ ...some(), diagrams: { g0: { id: 'g0', name: 'Inside', ...contentOf(some()) } } })

  /** The loops in memory of every diagram of the document, the open one first. */
  const records = (doc: ArchDocument) => [doc.loops, ...Object.values(subDiagramsOf(doc)).map((inside) => inside.loops)]

  it('a thousand questions about a new loop list the loops of no diagram', () => {
    const doc = twoDiagrams()
    const listed = listingsOf(doc)
    const counts = countHomeLoops(doc)
    const counting = listed()
    expect(counting).toBe(2)
    for (let at = 0; at < 1000; at++) {
      expect(whyNoHomeLoop(doc, 'a', 'b', undefined, doc, counts)).toBeNull()
      expect(createHomeLoop(doc, { id: `h${at}`, home: 'a', end: 'c' }, doc, counts)?.color).toBe(HOME_LOOP_COLORS[0])
    }
    expect(listed() - counting).toBe(0)
  })

  it('a new loop that is handed no count lists the loops of its diagram three times at the most', () => {
    const doc = twoDiagrams()
    const listed = listingsOf(doc)
    expect(createHomeLoop(doc, { id: 'h1', home: 'a', end: 'b' }, doc)?.color).toBe(HOME_LOOP_COLORS[0])
    // One of the listings is of the diagram inside: the document is counted whole.
    expect(listed() - 1).toBeLessThanOrEqual(3)
  })

  /**
   * Twelve hundred loops made from numbers, asked and laid in turn in the two diagrams of a document: good ones,
   * taken pairs, one shape twice, a shape that is not there, a home that is no text; a colour given, none given
   * and one that is none. What was answered for each, and the loops in memory at the end.
   */
  function laid(counted: boolean, withDocument: boolean) {
    const doc = twoDiagrams()
    const counts = counted ? countHomeLoops(doc) : undefined
    const of = withDocument ? doc : undefined
    const { int, pick } = random(11)
    const shapes = [...Object.keys(doc.nodes), 'gone', 7 as unknown as ID]
    const colors: Array<Color | undefined> = [undefined, undefined, '#123456', ' #ABC ', 'red', HOME_LOOP_COLORS[1]]
    const answers = Array.from({ length: 1200 }, (_, at) => {
      const content: DiagramContent = int(2) === 0 ? doc : subDiagramsOf(doc).g0
      const asked = { id: `h${at}`, home: pick(shapes), end: pick(shapes), color: pick(colors) }
      const why = whyNoHomeLoop(content, asked.home, asked.end, undefined, of, counts)
      const made = createHomeLoop(content, asked, of, counts)
      if (made) putHomeLoop(content, made, counts)
      return { why, made }
    })
    return { answers, records: records(doc) }
  }

  it.each([['with its document', true], ['without its document', false]] as const)('answers for every loop as the diagrams do, asked %s', (_, withDocument) => {
    const counted = laid(true, withDocument)
    expect(counted).toEqual(laid(false, withDocument))
    // The numbers ask every rule: each reason is answered, and loops are made with a colour of their own and with the next one.
    const reasons = new Set(counted.answers.map(({ why }) => why?.why))
    expect([...reasons].sort((a, b) => String(a).localeCompare(String(b)))).toEqual(['noEnd', 'noHome', 'same', 'taken', undefined])
    expect(counted.answers.filter(({ made }) => made).length).toBeGreaterThan(300)
    expect(counted.answers.filter(({ why, made }) => why === null && !made).length).toBeGreaterThan(30)
  })

  it.each([['counted', true], ['not counted', false]] as const)('the 2,000th loop of a diagram is made and the next is refused as full, %s', (_, counted) => {
    const doc = withManyHomeLoops(row(), LIMITS.loops - 1)
    const counts = counted ? countHomeLoops(doc) : undefined
    const last = createHomeLoop(doc, { id: 'h1', home: 'a', end: 'b' }, doc, counts)
    expect(last).not.toBeNull()
    putHomeLoop(doc, last as HomeLoop, counts)
    expect(homeLoopsOf(doc)).toHaveLength(LIMITS.loops)
    expect(whyNoHomeLoop(doc, 'b', 'c', undefined, doc, counts)).toEqual({ why: 'full' })
    expect(whyNoHomeLoop(doc, 'b', 'c', undefined, undefined, counts)).toEqual({ why: 'full' })
    expect(createHomeLoop(doc, { id: 'h2', home: 'b', end: 'c' }, doc, counts)).toBeNull()
  })

  it.each([['counted', true], ['not counted', false]] as const)('the 20,000th loop of a document is made and the next is refused as full, %s', (_, counted) => {
    const doc = withLoopedDiagrams(row(), LIMITS.loopsInAll / LIMITS.loops, LIMITS.loops)
    dropHomeLoops(subDiagramsOf(doc).g0, ['m0'])
    const counts = counted ? countHomeLoops(doc) : undefined
    const last = createHomeLoop(doc, { id: 'h1', home: 'a', end: 'b' }, doc, counts)
    expect(last).not.toBeNull()
    putHomeLoop(doc, last as HomeLoop, counts)
    expect(records(doc).reduce((sum, loops) => sum + Object.keys(loops ?? {}).length, 0)).toBe(LIMITS.loopsInAll)
    expect(whyNoHomeLoop(doc, 'b', 'c', undefined, doc, counts)).toEqual({ why: 'full' })
    expect(createHomeLoop(doc, { id: 'h2', home: 'b', end: 'c' }, doc, counts)).toBeNull()
    // Its own diagram has room: asked without the document, the loop can be.
    expect(whyNoHomeLoop(doc, 'b', 'c', undefined, undefined, counts)).toBeNull()
  })

  it('a loop that is put under the id of one that is there is counted as no new loop', () => {
    const doc = withManyHomeLoops(row(), LIMITS.loops - 1)
    const counts = countHomeLoops(doc)
    putHomeLoop(doc, { ...homeLoopsOf(doc)[0], color: '#123456' }, counts)
    expect(counts.inAll()).toBe(LIMITS.loops - 1)
    expect(whyNoHomeLoop(doc, 'a', 'b', undefined, doc, counts)).toBeNull()
  })
})
