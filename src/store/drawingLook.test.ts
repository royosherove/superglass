import { beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api'
import { lookGround, LOOKS, madeAutomatic, shapeIntoLook, turned } from '../look/palette'
import type { LookAsked } from '../look/palette'
import { drawingByChance, handSteps, walked, walkedWithTwin, writtenAndRead } from '../look/testing/chance'
import type { HandStep } from '../look/testing/chance'
import { FOUR_AUTOMATIC, FOUR_CHOSEN, fourOf, OWN_COLOURS } from '../look/testing/ownColours'
import { createDocument } from '../model/defaults'
import type { NewNodeInput } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { useDoc } from './docStore'

/** The step that turns the whole drawing to a look: the colours and the two settings that keep the way back, together. */

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const lay = (look: LookAsked) => useDoc.getState().setDrawingLook(look)

function drawing(): ArchDocument {
  return applyOps(createDocument('A look, laid'), [
    { op: 'setSettings', background: 'paper' },
    { op: 'addShape', id: 'white', kind: 'box', label: 'White box', style: { fill: 'white' } },
    { op: 'addShape', id: 'note', kind: 'note', label: 'A note' },
    { op: 'connect', id: 'line', from: 'white', to: 'note' },
  ]).doc
}

beforeEach(() => useDoc.getState().setDocument(drawing()))

describe('the step that turns a drawing to a look', () => {
  it('writes the colours and the two settings as one step of Undo, and answers the count', () => {
    const before = doc()
    const count = lay('neon')
    expect(steps()).toBe(1)
    expect(turned(count)).toBeGreaterThan(0)
    expect([doc().settings.background, doc().settings.palette, doc().settings.paletteOver]).toEqual([lookGround('neon'), 'neon', before.settings.background])
    expect(doc().nodes.white.style.fill).not.toBe(before.nodes.white.style.fill)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('laid again writes no step and counts nothing', () => {
    lay('dark')
    const laid = doc()
    expect(turned(lay('dark'))).toBe(0)
    expect([steps(), doc()]).toEqual([1, laid])
  })

  it('"none" gives the drawing back in one step and takes both settings away', () => {
    const before = doc()
    lay('dark')
    expect(turned(lay('none'))).toBeGreaterThan(0)
    expect(steps()).toBe(2)
    expect('palette' in doc().settings || 'paletteOver' in doc().settings).toBe(false)
    expect([doc().settings, doc().nodes, doc().edges]).toEqual([before.settings, before.nodes, before.edges])
    expect(turned(lay('none'))).toBe(0)
    expect(steps()).toBe(2)
  })

  it('answers how many line, text and connector colours of one\'s own became automatic: "none" gives them back, and so does Undo', () => {
    useDoc.getState().setDocument(applyOps(createDocument('Colours of my own'), OWN_COLOURS).doc)
    expect(madeAutomatic(lay('dark'))).toBe(4)
    expect(fourOf(doc())).toEqual(FOUR_AUTOMATIC)
    lay('none')
    expect(fourOf(doc())).toEqual(FOUR_CHOSEN)
    useDoc.getState().undo()
    expect(fourOf(doc())).toEqual(FOUR_AUTOMATIC)
    useDoc.getState().undo()
    expect(fourOf(doc())).toEqual(FOUR_CHOSEN)
  })

  it('a colour changed while a look stands is the person\'s: "none" leaves it, and one Undo brings the automatic colour back with what the look kept', () => {
    useDoc.getState().setDocument(applyOps(createDocument('Colours of my own'), OWN_COLOURS).doc)
    lay('dark')
    const laid = doc()
    useDoc.getState().apply((draft) => {
      draft.nodes.ownline.style.stroke = '#00ff00'
    })
    expect('strokeDrawn' in doc().nodes.ownline.style).toBe(false)
    useDoc.getState().undo()
    expect(doc()).toBe(laid)
    useDoc.getState().redo()
    lay('none')
    expect(fourOf(doc())).toEqual(['#d00000', '#00ff00', '#002200', '#101060'])
  })

  it('writes the letters that the operation writes, there and back, on drawings made by chance', () => {
    const byTheStore = (from: ArchDocument, look: LookAsked): ArchDocument => {
      useDoc.getState().setDocument(from)
      lay(look)
      return doc()
    }
    const byTheOperation = (from: ArchDocument, look: LookAsked): ArchDocument => applyOps(from, [{ op: 'setSettings', palette: look }]).doc
    for (let seed = 7100; seed < 7140; seed += 1) {
      const drawn = writtenAndRead(drawingByChance(seed)).doc
      expect(walked(drawn, byTheStore, false)).toEqual(walked(drawn, byTheOperation, false))
      for (const look of ['dark', 'neon'] as const) expect(serializeDocument(byTheStore(drawn, look))).toBe(serializeDocument(byTheOperation(drawn, look)))
    }
  })

  it('a drawing walked through looks with changes by hand between them, each a step of the store, comes out of its look as its twin that never was in one: 120 drawings made by chance, colours of a look typed in them and by the hands', () => {
    const byTheStore = (from: ArchDocument, look: LookAsked, background?: string): ArchDocument => {
      if (background !== undefined) return applyOps(from, [{ op: 'setSettings', palette: look, background }]).doc
      useDoc.getState().setDocument(from)
      lay(look)
      return doc()
    }
    /** The one value that the step changed, written as the twin has it, or the shape that it added, added where the twin has it; with Undo and Redo after it for every other drawing. */
    const byAStep = (again: boolean) => (from: ArchDocument, step: HandStep, twin: ArchDocument): ArchDocument => {
      const { wrote, added } = step
      if (added) {
        const { kind, concept, label, style } = (step.ops ?? [])[0] as Pick<NewNodeInput, 'kind' | 'concept' | 'label' | 'style'>
        const { layerId, position } = twin.nodes[added]
        useDoc.getState().setDocument(from)
        useDoc.getState().addNode({ id: added, kind, concept, label, style, layerId, x: position.x, z: position.z })
        if (again) {
          useDoc.getState().undo()
          useDoc.getState().redo()
        }
        // What the step writes on its new shape after it added it goes by the operations.
        return applyOps(doc(), (step.ops ?? []).slice(1)).doc
      }
      if (!wrote) return applyOps(from, step.ops ?? []).doc
      useDoc.getState().setDocument(from)
      const styleOf = (one: ArchDocument): Record<string, unknown> => one[wrote.in][wrote.id].style as object as Record<string, unknown>
      const value = styleOf(twin)[wrote.field]
      useDoc.getState().apply((draft) => {
        styleOf(draft)[wrote.field] = value
      })
      if (again) {
        useDoc.getState().undo()
        useDoc.getState().redo()
      }
      return doc()
    }
    const red: number[] = []
    for (let seed = 7600; seed < 7720; seed += 1) {
      const out = walkedWithTwin(writtenAndRead(drawingByChance(seed)).doc, handSteps(seed), { lay: byTheStore, hand: byAStep(seed % 2 === 1) })
      if (out.lit !== out.twin || out.said.length > 0) red.push(seed)
    }
    expect(red).toEqual([])
  })

  it('Change shape while a look stands: the shape wears its own border at once, one Undo takes the change back, and "none" gives the shape that the same change makes with no look', () => {
    const drawn = applyOps(createDocument('Change shape'), [{ op: 'addShape', id: 'a', kind: 'box', label: 'a', style: { stroke: '#222222', textColor: '#111111' } }, { op: 'addShape', id: 'z', kind: 'zone', label: 'z' }]).doc
    const change = (): void => {
      useDoc.getState().becomeShape(['a'], { concept: 'database' })
      useDoc.getState().becomeShape(['z'], { kind: 'box' })
    }
    useDoc.getState().setDocument(drawn)
    change()
    const twin = serializeDocument(doc())
    useDoc.getState().setDocument(drawn)
    lay('dark')
    const dark = doc()
    change()
    expect([doc().nodes.a.style.stroke, doc().nodes.a.style.textColor, doc().nodes.z.style.opacity]).toEqual(['#222222', '#111111', 1])
    useDoc.getState().undo()
    useDoc.getState().undo()
    expect(doc()).toBe(dark)
    useDoc.getState().redo()
    useDoc.getState().redo()
    lay('none')
    expect(serializeDocument(doc())).toBe(twin)
  })

  it('"none" takes the two settings away where no colour of the look is left', () => {
    lay('dark')
    useDoc.getState().apply((draft) => {
      draft.settings.background = '#ffffff'
      for (const node of Object.values(draft.nodes)) node.style.fill = '#c0ffee'
    })
    expect(turned(lay('none'))).toBe(0)
    expect('palette' in doc().settings || 'paletteOver' in doc().settings).toBe(false)
  })

  it('updateSettings takes neither setting: the look is laid by its step alone', () => {
    // @ts-expect-error the look is not among what updateSettings lays
    const look: Parameters<ReturnType<typeof useDoc.getState>['updateSettings']>[0] = { palette: 'dark' }
    // @ts-expect-error nor is the canvas colour that the look replaced
    const over: Parameters<ReturnType<typeof useDoc.getState>['updateSettings']>[0] = { paletteOver: '#ffffff' }
    expect([look, over]).toHaveLength(2)
  })
})

describe('a shape that a step of the store adds while a look stands', () => {
  const add = (input: Partial<NewNodeInput>) => (): string => useDoc.getState().addNode({ id: 'new', layerId: doc().groundLayerId, x: 600, z: 0, ...input })
  const ADDS: Array<[name: string, add: () => string | null]> = [
    ['a plain box', add({ kind: 'box' })],
    ['a sticky note', add({ kind: 'note' })],
    ['a zone', add({ kind: 'zone' })],
    ['a text', add({ kind: 'text' })],
    ['a ready-made database', add({ concept: 'database' })],
    ['a box in a fill and a line of its own', add({ kind: 'box', style: { fill: '#c0ffee', stroke: '#002200' } })],
    ['the shape that wraps two shapes', () => useDoc.getState().wrapNodes(['white', 'note'], { kind: 'roundedBox', label: 'Both' })],
  ]

  describe.each(LOOKS)('in the look "%s"', (look) => {
    it.each(ADDS)('%s comes in the look in the step that adds it, one Undo takes it and one Redo brings it back in the look, the look laid again writes no step, and "none" gives the shape that the same step adds with no look', (_name, added) => {
      const twinId = added() ?? ''
      const twin = doc().nodes[twinId]
      useDoc.getState().setDocument(drawing())
      lay(look)
      const before = steps()
      const id = added() ?? ''
      const inLook = doc().nodes[id].style
      expect(inLook).toEqual(shapeIntoLook(twin, doc().settings).style)
      expect(steps()).toBe(before + 1)
      useDoc.getState().undo()
      expect(doc().nodes[id]).toBeUndefined()
      useDoc.getState().redo()
      expect(doc().nodes[id].style).toEqual(inLook)
      const stands = doc()
      lay(look)
      expect([doc() === stands, steps()]).toEqual([true, before + 1])
      lay('none')
      expect(doc().nodes[id].style).toEqual(twin.style)
    })

    it('a box that is added in the fill and the line of the box beside it stands in them, and "none" leaves it in them', () => {
      lay(look)
      const { fill, stroke } = doc().nodes.white.style
      const id = add({ kind: 'box', style: { fill, stroke } })()
      expect([doc().nodes[id].style.fill, doc().nodes[id].style.stroke]).toEqual([fill, stroke])
      lay('none')
      expect([doc().nodes[id].style.fill, doc().nodes[id].style.stroke]).toEqual([fill, stroke])
    })
  })
})
