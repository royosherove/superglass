import { describe, expect, it } from 'vitest'
import { contentOf } from '../model/diagrams'
import { drawingsOf } from './check'
import { LEAST_TRUSTED_ON_TOP } from './crossings'
import { levelSkips, levelsShown } from './levels'
import { lineIn } from './linesTesting'
import { seededInLayers } from './seededTesting'
import { made, notesOverLevels, storeys, STRAYS_OF_THREE, TRUST_BOUNDARY, withStrayLayer } from './testing'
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

describe('the flows of a diagram that skip a level of trust', () => {
  const skipping = ({ doc }: Pick<Made, 'doc'>): string[] => levelSkips(drawingsOf(doc)[0]).map((flow) => flow.connector)

  it('are the flows that cross a trust boundary past a level, in the order of the file, where the diagram shows levels', () => {
    const d = storeys()
    d.flow('user', 'store')
    d.flow('store', 'user')
    expect(skipping(d)).toEqual(['user>store', 'store>user'])
  })

  it('are none of a flow that begins or ends on a layer without a trust boundary, whatever layers it passes: a note laid over two levels', () => {
    const d = notesOverLevels()
    d.flow('store', 'note')
    expect(drawingsOf(d.doc)[0].reading.flows.map((flow) => [flow.connector, flow.crosses.length > 0, flow.past])).toContainEqual(['note>store', true, ['cloud']])
    expect(skipping(d)).toEqual([])
  })

  it('are none of a flow whose only passed layer holds no trust boundary: such a layer is no level', () => {
    const d = storeys()
    delete d.doc.nodes.cloud
    d.flow('user', 'store')
    expect(drawingsOf(d.doc)[0].reading.flows.map((flow) => [flow.connector, flow.crosses.length > 0, flow.past])).toContainEqual(['user>store', true, ['services']])
    expect(skipping(d)).toEqual([])
  })

  it('are the same with one shape alone on a new layer without a trust boundary: on top, at the bottom or in between, shown or hidden', () => {
    const d = storeys()
    d.flow('user', 'store')
    for (const { place, hidden } of STRAYS_OF_THREE) expect(skipping({ doc: withStrayLayer(d.doc, place, hidden) }), `at ${place}, hidden ${hidden}`).toEqual(['user>store'])
  })

  it('pass only the layers between their two ends that hold a trust boundary', () => {
    const d = storeys()
    d.flow('user', 'store')
    const [main] = drawingsOf(withStrayLayer(d.doc, 2))
    expect(main.reading.flows.find((flow) => flow.connector === 'user>store')?.past).toEqual(['spare', 'services'])
    expect(levelSkips(main).map((flow) => flow.past)).toEqual([['services']])
  })

  it('are, of 3,000 drawings in layers made by chance, each flow that crosses a trust boundary between two layers that hold one past a layer that holds one, and one more layer without a trust boundary changes none', () => {
    const wrong: number[] = []
    let [said, drawingsWithoutLevels] = [0, 0]
    for (let seed = 1; seed <= 3000; seed++) {
      const doc = seededInLayers(seed)
      const [main] = drawingsOf(doc)
      const fenced = new Set(Object.values(doc.nodes).flatMap((shape) => (shape.concept === TRUST_BOUNDARY ? [shape.layerId] : [])))
      const due = main.reading.flows
        .filter((flow) => flow.crosses.length > 0 && fenced.has(flow.from) && fenced.has(flow.to) && flow.past.some((layer) => fenced.has(layer)))
        .map((flow) => flow.connector)
      const stray = withStrayLayer(doc, (seed >> 1) % (doc.layers.length + 1), seed % 2 === 0)
      if (JSON.stringify([skipping({ doc }), skipping({ doc: stray })]) !== JSON.stringify([due, due])) wrong.push(seed)
      said += due.length
      if (due.length > 0 && levelsShown(main).length === 0) drawingsWithoutLevels++
    }
    expect(wrong).toEqual([])
    // Many such flows are among them, also in drawings that show no levels of trust.
    expect(said).toBeGreaterThan(300)
    expect(drawingsWithoutLevels).toBeGreaterThan(30)
  })
})
