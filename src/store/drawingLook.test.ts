import { beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api'
import { lookGround, madeAutomatic, turned } from '../look/palette'
import { FOUR_AUTOMATIC, FOUR_CHOSEN, fourOf, OWN_COLOURS } from '../look/testing/ownColours'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from './docStore'

/** The step that turns the whole drawing to a look: the colours and the two settings that keep the way back, together. */

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const lay = (look: 'dark' | 'neon' | 'none') => useDoc.getState().setDrawingLook(look)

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

  it('answers how many line, text and connector colours of one\'s own became automatic: "none" leaves them so, and Undo gives them back', () => {
    useDoc.getState().setDocument(applyOps(createDocument('Colours of my own'), OWN_COLOURS).doc)
    expect(madeAutomatic(lay('dark'))).toBe(4)
    expect(madeAutomatic(lay('none'))).toBe(0)
    expect(fourOf(doc())).toEqual(FOUR_AUTOMATIC)
    useDoc.getState().undo()
    useDoc.getState().undo()
    expect(fourOf(doc())).toEqual(FOUR_CHOSEN)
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
