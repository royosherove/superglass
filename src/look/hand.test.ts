import { describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, NodeStyle } from '../model/types'
import { handWins } from './hand'
import { keptOf, withKept } from './kept'
import { applyLook, shapeTurned } from './palette'
import type { LookAsked } from './palette'
import { writtenAndRead } from './testing/chance'
import { OWN_COLOURS } from './testing/ownColours'

// The one shape that the hand reads through the look is counted; it does what it does.
vi.mock('./palette', async (original) => {
  const real = await original<typeof import('./palette')>()
  return { ...real, shapeTurned: vi.fn(real.shapeTurned) }
})

/** The rule laid as everything lays it. */
function laid(doc: ArchDocument, look: LookAsked, background?: string): ArchDocument {
  const turn = applyLook(doc, look, keptOf(doc.settings), background)
  return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
}

/** The drawing of colours of one's own in the dark look: a line, a text colour and a connector colour are kept beside the automatic ones. */
function dark(): ArchDocument {
  const drawn = applyOps(createDocument('Colours of my own'), OWN_COLOURS).doc
  const turn = applyLook(drawn, 'dark')
  return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
}

/** The drawing with the style of one shape changed, every other object the very same. */
const restyled = (doc: ArchDocument, id: string, style: Partial<NodeStyle>): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], style: { ...doc.nodes[id].style, ...style } } } })

describe('a value that a look kept, after a step that is not the look\'s', () => {
  it('stays where the step changed nothing of its shape: the very drawing comes back', () => {
    const start = dark()
    const end = restyled(start, 'plain', { bold: false })
    expect(handWins(start, start)).toBe(start)
    expect(handWins(start, end)).toBe(end)
  })

  it('leaves a shape and a connector that say no style as they came, and throws nothing', () => {
    const start = dark()
    const bare = { ...start, nodes: { ...start.nodes, bare: { ...start.nodes.plain, id: 'bare', style: undefined } }, edges: { ...start.edges, bareline: { ...start.edges.navy, id: 'bareline', style: undefined } } } as unknown as ArchDocument
    const after = handWins(start, bare)
    expect([after.nodes.bare, after.edges.bareline]).toEqual([bare.nodes.bare, bare.edges.bareline])
    expect(after.nodes.ownline.style.strokeDrawn).toBe('#333333')
  })

  it('goes where the step left its value other than it was, and only that one', () => {
    const start = dark()
    const after = handWins(start, restyled(start, 'mine', { stroke: '#ff0000' }))
    expect(['strokeDrawn' in after.nodes.mine.style, after.nodes.mine.style.stroke]).toEqual([false, '#ff0000'])
    expect([after.nodes.ownline.style.strokeDrawn, after.nodes.redwords.style.textColorDrawn, after.edges.navy.style.colorDrawn]).toEqual(['#333333', '#d00000', '#101060'])
  })

  it('goes where the new value is one that a look writes too: the change is the hand\'s whatever it wrote', () => {
    const neon = applyLook(applyOps(createDocument('Colours of my own'), OWN_COLOURS).doc, 'neon')
    const start = { ...neon.doc, settings: withKept(neon.doc.settings, neon.kept) }
    expect(start.nodes.ownline.style.stroke).not.toBe('auto')
    expect('strokeDrawn' in handWins(start, restyled(start, 'ownline', { stroke: 'auto' })).nodes.ownline.style).toBe(false)
  })

  it('stays where the step wrote the value that stood', () => {
    const start = dark()
    const end = restyled(start, 'ownline', { stroke: 'auto', bold: false })
    expect(handWins(start, end)).toBe(end)
  })

  it('goes from a shape that comes into a drawing that is in no look, and stays on a copy in a drawing that is in one', () => {
    const start = dark()
    const copy = { ...start.nodes.ownline, id: 'copy' }
    const copied = handWins(start, { ...start, nodes: { ...start.nodes, copy } })
    expect(copied.nodes.copy.style.strokeDrawn).toBe('#333333')
    const plain = createDocument('In no look')
    const pasted = handWins(plain, { ...plain, nodes: { copy } })
    expect(['strokeDrawn' in pasted.nodes.copy.style, pasted.nodes.copy.style.stroke]).toEqual([false, 'auto'])
  })

  it('goes with a colour that the same batch wrote after it laid the look', () => {
    const start = applyOps(createDocument('Colours of my own'), OWN_COLOURS).doc
    const after = applyOps(start, [{ op: 'setSettings', palette: 'dark' }, { op: 'updateShape', shape: 'ownline', style: { stroke: '#ff0000' } }]).doc
    expect(['strokeDrawn' in after.nodes.ownline.style, after.nodes.ownline.style.stroke, after.nodes.mine.style.strokeDrawn]).toEqual([false, '#ff0000', '#002200'])
  })

  it('stays where the step says that the same look wrote over the value: without that word the write is a hand\'s, kept beside itself', () => {
    const start = laid(applyOps(createDocument('Laid again'), [{ op: 'addShape', id: 'a', kind: 'box', label: 'a', style: { fill: '#c0ffee', stroke: '#002200' } }]).doc, 'neon')
    const filled = handWins(start, restyled(start, 'a', { fill: '#ffffff' }))
    const again = laid(filled, 'neon')
    expect([filled.nodes.a.style.strokeDrawn, again.nodes.a.style.stroke]).toEqual(['#002200', '#e8fbff'])
    expect(handWins(filled, again, [{ before: filled, after: again }])).toBe(again)
    expect(handWins(filled, again).nodes.a.style.strokeDrawn).toBe('#e8fbff')
  })

  it('is kept beside a value of a look that a hand wrote, and "As drawn" leaves that value as it was written', () => {
    const start = dark()
    const after = handWins(start, restyled(start, 'ownline', { stroke: '#E8FBFF', fill: '#0b0f17', textColor: '#00ff00' }))
    const { strokeDrawn, fillDrawn } = after.nodes.ownline.style
    expect([strokeDrawn, fillDrawn, 'textColorDrawn' in after.nodes.ownline.style]).toEqual(['#E8FBFF', '#0b0f17', false])
    const back = laid(after, 'none').nodes.ownline.style
    expect([back.stroke, back.fill, back.textColor, 'strokeDrawn' in back]).toEqual(['#E8FBFF', '#0b0f17', '#00ff00', false])
  })

  it('looks at each shape whose colours a step changed, twice through the look, and at no other: three of 20,000 shapes', () => {
    const doc = createDocument('Twenty thousand')
    for (let index = 0; index < 20_000; index += 1) doc.nodes[`n${index}`] = createNode({ id: `n${index}`, kind: 'box', layerId: doc.groundLayerId, x: index % 200, z: Math.floor(index / 200) })
    const neon = laid(doc, 'neon')
    const read = vi.mocked(shapeTurned)
    read.mockClear()
    applyOps(neon, [{ op: 'updateShape', shapes: 'all', lift: 1 }])
    expect(read).toHaveBeenCalledTimes(0)
    applyOps(neon, [{ op: 'updateShape', shapes: ['n1', 'n300', 'n19999'], style: { stroke: '#00ff00' } }])
    expect(read).toHaveBeenCalledTimes(6)
  })

  it('goes from a shape that becomes one that its shape theme draws, which holds no kept colour: its file is read without a line', () => {
    const start = dark()
    expect(start.nodes.ownline.style.strokeDrawn).toBe('#333333')
    const turned = applyOps(start, [{ op: 'updateShape', shape: 'ownline', concept: 'database' }]).doc
    expect(Object.keys(turned.nodes.ownline.style).filter((name) => name.endsWith('Drawn'))).toEqual([])
    expect(turned.nodes.redwords.style.textColorDrawn).toBe('#d00000')
    expect(writtenAndRead(turned).said).toEqual([])
    expect([turned.nodes.ownline.style.stroke, laid(turned, 'none').nodes.ownline.style.stroke]).toEqual(['#333333', '#333333'])
  })

  it('goes in a diagram inside a shape as in the first, and "As drawn" then leaves the new colour', () => {
    const inside = applyOps(createDocument('Inside'), [
      { op: 'addShape', id: 'a', kind: 'box', label: 'a' },
      { op: 'createSubDiagram', shape: 'a', name: 'In' },
      { op: 'addShape', id: 'b', kind: 'box', label: 'b', diagram: 'In', style: { stroke: '#333333' } },
    ]).doc
    const laid = applyOps(inside, [{ op: 'setSettings', palette: 'dark' }]).doc
    const sub = Object.values(laid.diagrams ?? {})[0]
    expect(sub.nodes.b.style.strokeDrawn).toBe('#333333')
    const changed = applyOps(laid, [{ op: 'updateShape', shape: 'b', diagram: 'In', style: { stroke: '#00ff00' } }]).doc
    expect('strokeDrawn' in Object.values(changed.diagrams ?? {})[0].nodes.b.style).toBe(false)
    const back = applyLook(changed, 'none', keptOf(changed.settings)).doc
    expect(Object.values(back.diagrams ?? {})[0].nodes.b.style.stroke).toBe('#00ff00')
  })
})
