import { describe, expect, it } from 'vitest'
import { HOME_LOOP_COLORS } from '../model/homeLoop'
import type { HomeLoop } from '../model/types'
import { LIMITS, parseDocument } from '../model/validate'
import { NAME } from '../name.mjs'
import { itByTheClock, quickestOf } from '../testing/time'
import { expectSound, handwritten, random } from './testing/documents'
import type { Random, Raw } from './testing/documents'

/** Many loops in a file: the reader keeps and says what the rules of a loop say, and reads each loop once. */

const shapesNamed = (ids: readonly string[]): Raw =>
  Object.fromEntries(ids.map((id, at) => [id, { layerId: 'l_1', kind: 'box', label: id, position: { x: at * 200, z: 0 } }]))

interface Written {
  home?: string
  end?: string
  color?: string | number
}

/** The rules of a loop read plainly: each loop of a file is held against every loop that was kept before it. */
function plainly(shapes: readonly string[], written: ReadonlyArray<readonly [id: string, loop: Written]>): { kept: HomeLoop[]; said: string[] } {
  const kept: HomeLoop[] = []
  const said: string[] = []
  for (const [id, { home, end, color }] of written) {
    const removed = (why: string) => said.push(`Loop "${id}" was removed: ${why}.`)
    const taken = kept.find((loop) => loop.home === home && loop.end === end)
    if (home === undefined || !shapes.includes(home)) removed('its home is not a shape in the same diagram')
    else if (end === undefined || !shapes.includes(end)) removed('its end is not a shape in the same diagram')
    else if (home === end) removed('its home and its end are the same shape; a connector from a shape to itself belongs under "edges"')
    else if (taken) removed(`there is already a loop from this home to this end ("${taken.id}")`)
    else {
      const worn = kept.filter((loop) => loop.home === home || loop.end === home).map((loop) => loop.color.toLowerCase())
      const next = HOME_LOOP_COLORS.find((free) => !worn.includes(free)) ?? HOME_LOOP_COLORS[worn.length % HOME_LOOP_COLORS.length]
      const isColour = typeof color === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color.trim())
      if (color === undefined) said.push(`Loop "${id}": filled in the missing "color".`)
      else if (!isColour) said.push(`Loop "${id}": "color" was ${JSON.stringify(color)}, not a colour like "#3d6dff"; used "${next}".`)
      else if (color.trim() !== color) said.push(`Loop "${id}": "color" had spaces around it, which were removed.`)
      kept.push({ id, home, end, color: isColour ? color.trim() : next })
    }
  }
  return { kept, said }
}

const [FIRST] = HOME_LOOP_COLORS
const COLOURS = [...HOME_LOOP_COLORS, ...HOME_LOOP_COLORS, '#41E0FF', ' #3ddc97 ', '#ABC', 'auto', 'red', '#ffff', 12, undefined]

/** A drawing made from numbers: a few shapes and many loops, good ones among lost shapes, self loops, repeated pairs and bad colours. */
function drawing(rng: Random): { shapes: string[]; written: Array<[string, Written]> } {
  const shapes = Array.from({ length: 2 + rng.int(30) }, (_, at) => `s${at}`)
  const shape = () => (rng.int(12) === 0 ? rng.pick(['gone', undefined]) : rng.pick(shapes))
  const written = Array.from({ length: rng.int(601) }, (_, at): [string, Written] => {
    const loop: Written = { home: shape(), end: shape(), color: rng.pick(COLOURS) }
    // A key that says nothing is not in a file at all.
    return [`h${at}`, JSON.parse(JSON.stringify(loop))]
  })
  return { shapes, written }
}

/** So many loops, each from a home to an end of its own, in this colour or with none said. */
function loopsOfTheirOwn(shapes: readonly string[], howMany: number, color?: string): Raw {
  const pairs = shapes.flatMap((home) => shapes.filter((end) => end !== home).map((end) => ({ home, end, color })))
  expect(pairs.length).toBeGreaterThanOrEqual(howMany)
  return Object.fromEntries(pairs.slice(0, howMany).map((pair, at) => [`h${at}`, pair]))
}

/** Forty-six shapes, written in full so that they say nothing: enough pairs for a diagram's worth of loops. */
const SHAPES = Array.from({ length: 46 }, (_, at) => `s${at}`)
const WRITTEN_SHAPES = parseDocument(handwritten({ nodes: shapesNamed(SHAPES) })).doc.nodes
const inside = (id: string, loops: unknown): Raw => ({ id, name: id, layers: handwritten().layers, groundLayerId: 'l_1', nodes: WRITTEN_SHAPES, edges: {}, views: [], loops })

/** A file with 500 loops in its main diagram and a full diagram's worth in each of these diagrams inside. */
function fileWith(insides: Record<string, unknown>): Raw {
  return handwritten({ nodes: WRITTEN_SHAPES, loops: loopsOfTheirOwn(SHAPES, 500, FIRST), diagrams: insides })
}
const fullInsides = (howMany: number) => Object.fromEntries(Array.from({ length: howMany }, (_, at) => [`g${at}`, inside(`g${at}`, loopsOfTheirOwn(SHAPES, LIMITS.loops, FIRST))]))
/** How many loops the main diagram keeps, then each diagram inside. */
const keptIn = (doc: ReturnType<typeof parseDocument>['doc']) => [doc, ...Object.values(doc.diagrams ?? {})].map((diagram) => Object.keys(diagram.loops ?? {}).length)
const saidOfLoops = (warnings: readonly string[]) => warnings.filter((warning) => /loop/i.test(warning))
const TOO_MANY = `There were 22,500 loops in this diagram, counting the diagrams inside its shapes, more than the 20,000 ${NAME.display} keeps in all; kept the first 20,000.`

describe('the loops of a whole file', () => {
  it('more than 20,000 in all: the first are kept, diagram by diagram, with one sentence', () => {
    expect(LIMITS.loopsInAll).toBe(20_000)
    const { doc, warnings } = expectSound(fileWith(fullInsides(11)))
    expect(saidOfLoops(warnings)).toEqual([TOO_MANY])
    expect(keptIn(doc)).toEqual([500, ...Array.from({ length: 9 }, () => LIMITS.loops), 1_500, 0])
    expect(Object.keys(doc.diagrams?.g9.loops ?? {}).at(-1)).toBe('h1499')
    expect(doc.diagrams?.g10).not.toHaveProperty('loops')
  })

  it('a diagram that wrote its loops as a list is cut as one', () => {
    const insides = fullInsides(11)
    insides.g9.loops = Object.entries(insides.g9.loops as Raw).map(([id, loop]) => ({ id, ...(loop as Raw) }))
    const { doc, warnings } = expectSound(fileWith(insides))
    expect(saidOfLoops(warnings)).toEqual([TOO_MANY, 'Loops in diagram "g9" were stored as a list instead of by id; converted.'])
    expect(keptIn(doc)).toEqual([500, ...Array.from({ length: 9 }, () => LIMITS.loops), 1_500, 0])
    expect(Object.keys(doc.diagrams?.g9.loops ?? {}).at(-1)).toBe('h1499')
  })

  it('a diagram past the 20,000 has the names of its loops listed once and none of its loops read', () => {
    let listed = 0
    let read = 0
    const loops = new Proxy(fullInsides(1).g0.loops as Raw, {
      ownKeys: (target) => (listed++, Reflect.ownKeys(target)),
      get: (target, key, receiver) => (read++, Reflect.get(target, key, receiver)),
    })
    const insides = fullInsides(10)
    const { doc } = expectSound(handwritten({ nodes: WRITTEN_SHAPES, diagrams: { ...insides, g10: { ...insides.g0, loops } } }))
    expect(doc.diagrams?.g10).not.toHaveProperty('loops')
    expect({ listed, read }).toEqual({ listed: 1, read: 0 })
  })

  it('20,000 in all are kept and nothing is said', () => {
    const { doc, warnings } = expectSound(handwritten({ nodes: WRITTEN_SHAPES, diagrams: fullInsides(10) }))
    expect(saidOfLoops(warnings)).toEqual([])
    expect(keptIn(doc)).toEqual([0, ...Array.from({ length: 10 }, () => LIMITS.loops)])
  })
})

describe('many loops in a file', () => {
  it('forty drawings made from numbers are read as the rules say, loop for loop and sentence for sentence', () => {
    let loops = 0
    for (let seed = 1; seed <= 40; seed++) {
      const { shapes, written } = drawing(random(seed))
      const { kept, said } = plainly(shapes, written)
      const { doc, warnings, repairs } = expectSound(handwritten({ nodes: shapesNamed(shapes), loops: Object.fromEntries(written) }))
      expect(Object.values(doc.loops ?? {}), `drawing ${seed}`).toEqual(kept)
      // Each shape as terse as these says one sentence of its own first; the reader keeps no more than its limit.
      expect(warnings.slice(shapes.length), `drawing ${seed}`).toEqual(said.slice(0, LIMITS.warnings - shapes.length))
      expect(repairs, `drawing ${seed}`).toBe(shapes.length + said.length)
      loops += kept.length
    }
    // The drawings are worth reading: thousands of loops are kept in all, and thousands removed.
    expect(loops).toBeGreaterThan(2_000)
  })

  /** A handwritten file of one diagram with the most loops a file may hold, each between two shapes of its own. */
  const fullOfLoops = () => {
    const shapes = Array.from({ length: 60 }, (_, at) => `s${at}`)
    return handwritten({ nodes: shapesNamed(shapes), loops: loopsOfTheirOwn(shapes, LIMITS.loops) })
  }

  it(`${LIMITS.loops.toLocaleString('en-US')} loops in one diagram are all read`, () => {
    expect(Object.keys(parseDocument(fullOfLoops()).doc.loops ?? {})).toHaveLength(LIMITS.loops)
  })

  itByTheClock(`${LIMITS.loops.toLocaleString('en-US')} loops in one diagram are read in a moment: each loop is read once`, () => {
    const file = fullOfLoops()
    // Read loop against loop it took a second.
    expect(quickestOf(5, () => parseDocument(file))).toBeLessThan(50)
  })
})
