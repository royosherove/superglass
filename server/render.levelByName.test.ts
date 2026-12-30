import { describe, expect, it } from 'vitest'
import { applyOps } from '../src/api'
import { createDocument } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { Exporter } from './render'

/** The diagram inside a shape that an export is of, asked by its id or by its name, as the check asks for one. */

const box = (id: string, label: string, more: Record<string, unknown> = {}) => ({ op: 'addShape', kind: 'roundedBox', id, label, ...more })

/** A shop: `g1` "Inside the till", and `g2` and `g3` that both are called "Shelf". */
const SHOP: ArchDocument = applyOps(createDocument('Shop'), [
  box('till', 'Till'),
  box('left', 'Left wall'),
  box('right', 'Right wall'),
  { op: 'createSubDiagram', shape: 'till', name: 'Inside the till' },
  { op: 'createSubDiagram', shape: 'left', name: 'Shelf' },
  { op: 'createSubDiagram', shape: 'right', name: 'Shelf' },
  box('coins', 'Coins', { diagram: 'g1' }),
  box('flour', 'Flour', { diagram: 'g2' }),
  box('sugar', 'Sugar', { diagram: 'g3' }),
]).doc

async function drawn(diagram: unknown, doc = SHOP): Promise<string> {
  const file = await new Exporter({ appUrl: () => null }).export(doc, 'svg', { diagram: diagram as string, embedFont: false })
  return new TextDecoder().decode(file.bytes)
}

describe('an export of the diagram inside a shape', () => {
  it.each(['Inside the till', ' inside THE till ', 'g1'])('takes %j', async (word) => {
    const svg = await drawn(word)
    expect(svg).toContain('Coins')
    expect(svg).not.toContain('Right wall')
  })

  it('takes "main" as the check does: the main diagram', async () => {
    expect(await drawn('main')).toContain('Right wall')
  })

  it('refuses a name that two of them bear, with the id of each', async () => {
    await expect(drawn('shelf')).rejects.toMatchObject({ status: 400, message: '"options.diagram" "shelf" is the name of 2 diagrams inside shapes (g2, g3): use the id.' })
  })

  it('answers a word that names none with those that are there, each by its id and its name', async () => {
    await expect(drawn('Cellar')).rejects.toMatchObject({ status: 400, message: '"options.diagram" "Cellar" is not a sub-diagram of this document (it has g1 "Inside the till", g2 "Shelf", g3 "Shelf").' })
    await expect(drawn(7)).rejects.toMatchObject({ status: 400, message: '"options.diagram" 7 is not a sub-diagram of this document (it has g1 "Inside the till", g2 "Shelf", g3 "Shelf").' })
  })

  it('takes a diagram inside whose id is "main" by that id, as before', async () => {
    const inside = SHOP.diagrams!.g1
    expect(await drawn('main', { ...SHOP, nodes: { ...SHOP.nodes, till: { ...SHOP.nodes.till, explodesTo: 'main' } }, diagrams: { main: { ...inside, id: 'main' } } })).toContain('Coins')
  })
})
