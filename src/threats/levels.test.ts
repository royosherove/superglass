import { describe, expect, it } from 'vitest'
import { contentOf } from '../model/diagrams'
import { drawingsOf } from './check'
import { LEAST_TRUSTED_ON_TOP } from './crossings'
import { levelsShown } from './levels'
import { lineIn } from './linesTesting'
import { made, storeys } from './testing'
import type { Made } from './testing'

/** What the question answers for the main diagram of a drawing. */
const shown = ({ doc }: Made): readonly string[] => levelsShown(drawingsOf(doc)[0])

describe('whether a diagram shows levels of trust', () => {
  it('shows its layers as levels, from the least trusted one on, where each holds a trust boundary and a flow that crosses one changes its layer', () => {
    expect(shown(storeys())).toEqual(LEAST_TRUSTED_ON_TOP ? ['outside', 'services', 'data'] : ['data', 'services', 'outside'])
  })

  it('counts a boundary drawn as a line as the boundary of its layer', () => {
    const d = storeys()
    delete d.doc.nodes.street
    expect(shown(d)).toEqual([])
    d.shape('kiosk', 'outside', 9000, 0)
    lineIn(d, 'kerb', 'outside', 8500, 0)
    expect(shown(d)).toHaveLength(3)
  })

  it('asks nothing of a layer that holds no shape: it is no level', () => {
    const d = made(['data', 'empty', 'outside'])
    d.zone('vault', 'data', [0, 0, 1000, 1000])
    d.shape('store', 'data', 0, 0)
    d.zone('street', 'outside', [8000, 0, 1000, 1000])
    d.shape('user', 'outside', 8000, 0)
    d.flow('user', 'store')
    expect(shown(d)).toHaveLength(2)
    expect(shown(d)).not.toContain('empty')
  })

  it('shows none on one layer', () => {
    const d = made()
    d.zone('vault', 'ground', [0, 0, 1000, 1000])
    d.shape('store', 'ground', 0, 0)
    d.shape('user', 'ground', 4000, 0)
    d.flow('user', 'store')
    expect(shown(d)).toEqual([])
  })

  it('shows none where no flow that crosses a boundary changes its layer, whatever the other flows do', () => {
    const d = storeys()
    for (const id of Object.keys(d.doc.edges)) delete d.doc.edges[id]
    d.shape('kiosk', 'outside', 12000, 0)
    d.flow('kiosk', 'user')
    d.shape('desk', 'services', 12000, 0)
    d.shape('porch', 'outside', 16000, 0)
    d.flow('porch', 'desk')
    expect(drawingsOf(d.doc)[0].reading.flows.map(({ move, crosses }) => [move, crosses.length])).toEqual([
      ['stays', 1],
      ['falls', 0],
    ])
    expect(shown(d)).toEqual([])
  })

  it('shows none where a layer that holds a shape holds no trust boundary, such as notes laid over a drawing', () => {
    const d = storeys()
    delete d.doc.nodes.street
    expect(drawingsOf(d.doc)[0].reading.flows.some((flow) => flow.crosses.length > 0 && flow.move === 'falls')).toBe(true)
    expect(shown(d)).toEqual([])
  })

  it('is asked of each diagram alone: one inside a shape shows its own levels', () => {
    const d = made()
    d.shape('holder', 'ground', 0, 0)
    const inner = storeys().doc
    d.doc.nodes.holder.explodesTo = 'inner'
    d.doc.diagrams = { inner: { ...contentOf(inner), id: 'inner', name: 'Inside holder' } }
    const [main, inside] = drawingsOf(d.doc)
    expect(levelsShown(main)).toEqual([])
    expect(levelsShown(inside)).toHaveLength(3)
  })
})
