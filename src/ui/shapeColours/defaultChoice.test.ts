import { beforeEach, describe, expect, it } from 'vitest'
import { joinsLook } from '../../look/joins'
import { LOOKS, lookGround } from '../../look/palette'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, DocSettings, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { defaultChoice } from './defaultChoice'

/**
 * "Default" in a drawing that is in a look (Dark, Neon): a new shape comes there in the colours of the look, and
 * the choice gives a painted shape back as a new one of its kind comes there.
 */

const BRICK = '#a8432f'
const KINDS_TRIED = ['roundedBox', 'note', 'zone', 'cylinder'] as const

function drawingIn(look: (typeof LOOKS)[number]): { doc: ArchDocument; settings: DocSettings; fresh: NodeItem[] } {
  const doc = createDocument('In a look')
  doc.settings = { ...doc.settings, palette: look, background: lookGround(look) }
  const layerId = doc.layers[0].id
  const fresh = [
    ...KINDS_TRIED.map((kind) => joinsLook(createNode({ id: kind, layerId, kind }), doc.settings)),
    joinsLook(createNode({ id: 'tile', layerId, concept: 'model', theme: 'tiles' }), doc.settings),
  ]
  return { doc, settings: doc.settings, fresh }
}
const painted = (node: NodeItem): NodeItem => ({ ...node, style: { ...node.style, fill: BRICK } })

beforeEach(() => useDoc.getState().setDocument(createDocument()))

describe('"Default" in a drawing that is in a look', () => {
  it.each(LOOKS)('%s: a shape as it comes there wears it, each kind by itself', (look) => {
    const { settings, fresh } = drawingIn(look)
    for (const node of fresh) expect(defaultChoice([node], settings)?.checked, node.id).toBe(true)
    expect(defaultChoice(fresh, settings)?.checked).toBe(true)
  })

  it.each(LOOKS)('%s: a painted shape does not wear it, and its chip shows the colour a new shape comes in there', (look) => {
    const { settings, fresh } = drawingIn(look)
    for (const node of fresh.filter((one) => one.kind !== 'art')) {
      const choice = defaultChoice([painted(node)], settings)
      expect(choice?.checked, node.id).toBe(false)
      expect(choice?.color, node.id).toBe(node.style.fill.toLowerCase())
    }
  })

  it.each(LOOKS)('%s: pressed over painted shapes of unlike kinds, each is as a new one comes there, in one undo step', (look) => {
    const { doc, settings, fresh } = drawingIn(look)
    for (const node of fresh) doc.nodes[node.id] = painted(node)
    useDoc.getState().setDocument(doc)
    const before = useDoc.getState().past.length
    defaultChoice(Object.values(useDoc.getState().doc.nodes), settings)?.pick()
    expect(useDoc.getState().past.length).toBe(before + 1)
    for (const node of fresh) expect(useDoc.getState().doc.nodes[node.id].style, node.id).toEqual(node.style)
  })

  it('no shape with a background: no choice', () => {
    const { settings } = drawingIn(LOOKS[0])
    expect(defaultChoice([createNode({ layerId: 'l', kind: 'text' })], settings)).toBeNull()
  })
})
