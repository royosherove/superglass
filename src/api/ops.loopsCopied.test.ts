import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { subDiagramsOf } from '../model/diagrams'
import { homeLoopsOf } from '../model/homeLoop'
import { homeLoopsNotCopiedSentence } from '../model/homeLoopTravel'
import { withManyHomeLoops } from '../model/testing/homeLoops'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'
import { OpError } from './fields'
import { applyOps } from './ops'

/**
 * copyShapes brings the loop between two copied shapes, as a copy made by a person does (src/model/copy.ts),
 * and its answer counts the loops that came and names them.
 */

/** Gate, Shed and Well in a row, and a loop from Gate to Shed and back, `round`. */
function yard(): ArchDocument {
  const doc = createDocument('Yard')
  doc.settings.snapToGrid = false
  return applyOps(doc, [
    { op: 'addShape', id: 'gate', label: 'Gate', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'shed', label: 'Shed', position: { x: 300, z: 0 } },
    { op: 'addShape', id: 'well', label: 'Well', position: { x: 600, z: 0 } },
    { op: 'addLoop', id: 'round', home: 'gate', end: 'shed', color: '#ff9d5c' },
    { op: 'updateLoop', loop: 'round', outLabel: 'carry', wide: 0.4 },
  ]).doc
}

/** The yard with a second loop of the pair, the other way round. */
const bothWays = (): ArchDocument => applyOps(yard(), [{ op: 'addLoop', id: 'again', home: 'shed', end: 'gate' }]).doc

const PAIR = { op: 'copyShapes', shapes: ['gate', 'shed'] }

describe('copyShapes of two shapes with a loop between them', () => {
  it('lays the loop between the copies under a new id, as it was, and the answer counts it and names it', () => {
    const given = yard()
    const [round] = homeLoopsOf(given)
    const { doc, results } = applyOps(given, [PAIR])
    expect(results[0].say).toBe('Copied 2 shapes beside their originals in the diagram: the new shapes are n1, n2. 1 loop came with them: the new loop is h1.')
    expect(homeLoopsOf(doc)).toEqual([round, { ...round, id: 'h1', home: 'n1', end: 'n2' }])
    expect(Object.keys(results[0]).sort()).toEqual(['connectors', 'ids', 'op', 'say'])
  })

  it('brings both loops of a pair that has one each way, and the answer names both', () => {
    const { doc, results } = applyOps(bothWays(), [PAIR])
    expect(results[0].say).toMatch(/ 2 loops came with them: the new loops are h1, h2\.$/)
    expect(homeLoopsOf(doc).map((loop) => [loop.id, loop.home, loop.end])).toEqual([
      ['round', 'gate', 'shed'],
      ['again', 'shed', 'gate'],
      ['h1', 'n1', 'n2'],
      ['h2', 'n2', 'n1'],
    ])
  })

  it('brings no loop and says nothing of one where one shape of the pair is copied alone', () => {
    const given = yard()
    const { doc, results } = applyOps(given, [{ op: 'copyShapes', shapes: ['gate', 'well'] }])
    expect(results[0].say).toBe('Copied 2 shapes beside their originals in the diagram: the new shapes are n1, n2.')
    expect(homeLoopsOf(doc)).toEqual(homeLoopsOf(given))
  })

  it('into another diagram: the loop stands there between the copies, and the diagram of the originals keeps its one', () => {
    const given = applyOps(yard(), [{ op: 'createSubDiagram', shape: 'well', name: 'Inside Well' }]).doc
    const { doc, results } = applyOps(given, [{ ...PAIR, into: 'Inside Well' }])
    const [inside] = Object.values(subDiagramsOf(doc))
    expect(homeLoopsOf(doc)).toEqual(homeLoopsOf(given))
    expect(homeLoopsOf(inside).map((loop) => [loop.id, loop.home, loop.end, loop.outLabel])).toEqual([['h1', 'n1', 'n2', 'carry']])
    expect(results[0].say).toMatch(/ 1 loop came with them: the new loop is h1\./)
  })

  it('a later operation of the same batch names the new loop by its id and by its two shapes', () => {
    const { doc } = applyOps(yard(), [PAIR, { op: 'updateLoop', loop: 'h1', color: '#41e0ff' }, { op: 'updateLoop', loop: { home: 'n1', end: 'n2' }, backLabel: 'fetch' }])
    expect(homeLoopsOf(doc)[1]).toMatchObject({ id: 'h1', color: '#41e0ff', outLabel: 'carry', backLabel: 'fetch' })
  })
})

describe('copyShapes of a zone', () => {
  const withPlot = (): ArchDocument => applyOps(yard(), [{ op: 'addShape', id: 'plot', kind: 'zone', label: 'Plot', position: { x: 150, z: 0 }, size: { width: 640, depth: 400 } }]).doc

  it('with contents brings the loops of the shapes that stand in it', () => {
    const { doc, results } = applyOps(withPlot(), [{ op: 'copyShapes', shapes: ['plot'], contents: true }])
    expect(results[0].ids).toHaveLength(3)
    expect(homeLoopsOf(doc).map((loop) => loop.id)).toEqual(['round', 'h1'])
    expect(results[0].say).toMatch(/ 1 loop came with them: the new loop is h1\./)
  })

  it('without contents brings no loop of shapes that were not named', () => {
    const { doc, results } = applyOps(withPlot(), [{ op: 'copyShapes', shapes: ['plot'] }])
    expect(results[0].ids).toHaveLength(1)
    expect(homeLoopsOf(doc).map((loop) => loop.id)).toEqual(['round'])
    expect(results[0].say).not.toMatch(/came with them/)
  })
})

describe('copyShapes where a diagram holds nearly as many loops as it keeps', () => {
  it('is applied, takes the first of two loops, and the answer counts the one that was not copied', () => {
    const given = withManyHomeLoops(bothWays(), LIMITS.loops - 3)
    expect(homeLoopsOf(given)).toHaveLength(LIMITS.loops - 1)
    const { doc, results } = applyOps(given, [PAIR])
    expect(homeLoopsOf(doc)).toHaveLength(LIMITS.loops)
    expect(results[0].say).toMatch(/ 1 loop came with them: the new loop is h1\. /)
    expect(results[0].say?.endsWith(homeLoopsNotCopiedSentence(1))).toBe(true)
  })

  it('is applied at a full diagram, lays no loop and counts both', () => {
    const given = withManyHomeLoops(bothWays(), LIMITS.loops - 2)
    const { doc, results } = applyOps(given, [PAIR])
    expect(homeLoopsOf(doc)).toHaveLength(LIMITS.loops)
    expect(results[0].say).not.toMatch(/came with them/)
    expect(results[0].say?.endsWith(homeLoopsNotCopiedSentence(2))).toBe(true)
  })
})

describe('a name that every object answers, through copyShapes', () => {
  it('is refused as a name that fits no shape, and no loop is laid', () => {
    const word = String.fromCodePoint(95, 95, 112, 114, 111, 116, 111, 95, 95)
    const given = yard()
    expect(() => applyOps(given, [{ op: 'copyShapes', shapes: ['gate', word] }])).toThrow(OpError)
    expect(homeLoopsOf(given)).toHaveLength(1)
  })
})
