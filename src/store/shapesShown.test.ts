// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { countingList } from '../testing/countingList'
import { isEdgeShown, isLineAtHand, isNodeShown, isShapeAtHand, shapesShownIn } from './selectors'
import { useUI } from './uiStore'

describe('the shapes that are shown', () => {
  const doc = createDocument('Drawing')
  const upper = { ...createLayer('Upper', 1, 'l_upper'), visible: false }
  doc.layers.push(upper)
  doc.nodes.a = createNode({ id: 'a', layerId: doc.layers[0].id, x: 0, z: 0 })
  doc.nodes.b = createNode({ id: 'b', layerId: doc.layers[0].id, x: 300, z: 0 })
  doc.nodes.up = createNode({ id: 'up', layerId: upper.id, x: 0, z: 300 })

  it('are those on a layer that is visible', () => {
    expect([...shapesShownIn(doc, null)]).toEqual(['a', 'b'])
    expect([...shapesShownIn({ ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: true })) }, null)]).toEqual(['a', 'b', 'up'])
  })

  it('and, while only some shapes are on the stage, those of them', () => {
    expect([...shapesShownIn(doc, ['b', 'up', 'gone'])]).toEqual(['b'])
    expect([...shapesShownIn(doc, [])]).toEqual([])
  })
})

describe('whether a shape or a connector is on the stage', () => {
  afterEach(() => useUI.setState({ shownNodeIds: null, shownBy: null, phaseHolds: null }))

  const line = (n: number, from: string, to: string) => createEdge({ id: `e${n}`, source: from, target: to })

  it('is asked of the list that the store holds now: another list laid is another answer', () => {
    useUI.getState().showOnly(['a', 'b'])
    expect([isNodeShown('a'), isNodeShown('c'), isShapeAtHand('b'), isShapeAtHand('c')]).toEqual([true, false, true, false])
    expect([isEdgeShown(line(1, 'a', 'b')), isEdgeShown(line(2, 'a', 'c')), isLineAtHand(line(3, 'b', 'a'))]).toEqual([true, false, true])
    const first = useUI.getState().shownNodeIds
    useUI.getState().showOnly(['c'])
    expect([isNodeShown('a'), isNodeShown('c'), isEdgeShown(line(1, 'a', 'b'))]).toEqual([false, true, false])
    useUI.setState({ shownNodeIds: first })
    expect([isNodeShown('a'), isNodeShown('c')]).toEqual([true, false])
    useUI.getState().showOnly(null)
    expect([isNodeShown('a'), isNodeShown('c'), isEdgeShown(line(2, 'a', 'c'))]).toEqual([true, true, true])
  })

  /** 20,000 shapes with every second one left out, and a connector from each shape to the next. */
  const shapes = Array.from({ length: 20_000 }, (_, n) => `n${n}`)
  const half = shapes.filter((_, n) => n % 2 === 0)
  const lines = shapes.slice(0, -1).map((id, n) => line(n, id, shapes[n + 1]))

  it('reads the list of the shapes that show once, however many shapes and connectors are asked of it', () => {
    let reads = 0
    useUI.setState({ shownNodeIds: countingList(half, () => void reads++), shownBy: 'person' })
    // Counted from here: what the store reads of the list as it is laid is not the askers'.
    reads = 0
    const some = shapes.filter((_, n) => n % 100 < 3)
    expect(some.filter(isNodeShown)).toHaveLength(some.length / 3 + some.length / 3)
    expect(some.filter(isShapeAtHand)).toHaveLength(some.length / 3 + some.length / 3)
    expect(lines.slice(0, 300).filter((one) => isEdgeShown(one) || isLineAtHand(one))).toEqual([])
    expect(reads).toBe(half.length)
  })

  it('searches no list once a shape or once a connector', () => {
    useUI.setState({ shownNodeIds: half, shownBy: 'person' })
    // The entries of every list that is searched for one thing while all are asked.
    let walked = 0
    const searches = (['includes', 'indexOf'] as const).map((search) => {
      const plain = Array.prototype[search] as (this: unknown[], ...asked: unknown[]) => unknown
      return vi.spyOn(Array.prototype, search).mockImplementation(function (this: unknown[], ...asked: unknown[]) {
        walked += this.length
        return plain.apply(this, asked) as never
      })
    })
    const shown = shapes.filter(isNodeShown).length
    const atHand = shapes.filter(isShapeAtHand).length
    const linesShown = lines.filter((one) => isEdgeShown(one) || isLineAtHand(one)).length
    searches.forEach((search) => search.mockRestore())
    expect([shown, atHand, linesShown]).toEqual([half.length, half.length, 0])
    expect(walked).toBeLessThan(shapes.length)
  })
})
