// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { createLayer, createNode } from '../../model/defaults'
import type { DiagramContent, NodeItem } from '../../model/types'
import { NOTE_TYPED_ON_ONE_LINE, NOTE_WORDS, stickyNote } from '../../model/testing/documentNote'
import { asRead, shapeName } from './words'

/** The order a person reads a diagram in: what it answers on a small drawing, and what it costs on a large one, by count. */

const LAYERS = [createLayer('Ground', 0, 'ground'), createLayer('Top', 1, 'top')]

const shape = (id: string, layerId: string, x: number, z: number): NodeItem => createNode({ id, concept: 'queue', layerId, x, z, label: id })

function drawing(shapes: readonly NodeItem[], layers = LAYERS): Pick<DiagramContent, 'layers' | 'nodes'> {
  return { layers, nodes: Object.fromEntries(shapes.map((one) => [one.id, one])) }
}

const idsOf = (shapes: readonly NodeItem[]): string[] => shapes.map((one) => one.id)

describe('the order a person reads a diagram in', () => {
  const small = [shape('g-east', 'ground', 400, 0), shape('t-south', 'top', 0, 400), shape('g-west', 'ground', 0, 0), shape('t-north-east', 'top', 400, 0), shape('t-north-west', 'top', 0, 0)]

  it('names the top layer first and each layer row by row from the north-west', () => {
    expect(idsOf(asRead(drawing(small), idsOf(small)))).toEqual(['t-north-west', 't-north-east', 't-south', 'g-west', 'g-east'])
  })

  it('names the shapes asked for and no other, in the order of the diagram whatever the order they are asked in', () => {
    expect(idsOf(asRead(drawing(small), ['g-east', 'gone', 't-south', 't-north-west']))).toEqual(['t-north-west', 't-south', 'g-east'])
    expect(asRead(drawing(small), [])).toEqual([])
  })

  it('names a shape on a layer that the diagram does not have after every other, as the diagram holds it', () => {
    const astray = [shape('lost-b', 'gone', 0, 0), ...small, shape('lost-a', 'never', 0, 0)]
    expect(idsOf(asRead(drawing(astray), idsOf(astray)))).toEqual(['t-north-west', 't-north-east', 't-south', 'g-west', 'g-east', 'lost-b', 'lost-a'])
    expect(idsOf(asRead(drawing(astray, []), idsOf(astray)))).toEqual(idsOf(astray))
  })

  it('reads the layer of each of 20,000 shapes once and walks no list once a shape', () => {
    const layers = Array.from({ length: 5 }, (_, at) => createLayer(`Layer ${at + 1}`, at, `l${at}`))
    const shapes = Array.from({ length: 20_000 }, (_, n) => shape(`n${n}`, n % 400 === 0 ? 'gone' : `l${n % 5}`, (n % 40) * 200, Math.floor(n / 40) * 160))
    let layersRead = 0
    const counted = shapes.map(
      (one) =>
        new Proxy(one, {
          get(target, key, receiver) {
            if (key === 'layerId') layersRead++
            return Reflect.get(target, key, receiver)
          },
        }),
    )
    // The entries of every list that is searched for one thing while the order is made.
    let walked = 0
    const searches = (['includes', 'indexOf'] as const).map((search) => {
      const plain = Array.prototype[search] as (this: unknown[], ...asked: unknown[]) => unknown
      return vi.spyOn(Array.prototype, search).mockImplementation(function (this: unknown[], ...asked: unknown[]) {
        walked += this.length
        return plain.apply(this, asked) as never
      })
    })
    const read = asRead(drawing(counted, layers), idsOf(shapes))
    searches.forEach((search) => search.mockRestore())
    expect(read).toHaveLength(shapes.length)
    expect(idsOf(read.slice(-50))).toEqual(idsOf(shapes.filter((_, n) => n % 400 === 0)))
    expect(layersRead).toBe(shapes.length)
    expect(walked).toBeLessThan(shapes.length)
  })
})

describe('what a shape is called where shapes are wrapped', () => {
  it('is the words of a sticky note that is a small document, and the text as typed of a plain note', () => {
    expect(shapeName(stickyNote('ground'))).toBe(NOTE_WORDS)
    expect(shapeName(stickyNote('ground', 'plain'))).toBe(NOTE_TYPED_ON_ONE_LINE)
  })
})
