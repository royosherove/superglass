// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { isOfficialArt, registerShapeTheme, setFormerFills } from '../../../art/registry'
import { repaint, wearingFormerPaper } from '../../../extend/icons/repaint'
import { setKnown } from '../../../extend/known'
import { applyShapeTheme } from '../../../model/themes'
import type { ArchDocument } from '../../../model/types'
import { loadSample } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { startPaperOffer } from './paperOffer'

/**
 * "Repaint this drawing": offered where the open drawing wears a former paper of its
 * set, at the change and when such a drawing is opened; one undo step; a colour a person chose stays.
 */

const BLUE = '#0b3d91'
const GREEN = '#0b6b3a'
const RED = '#8a1c1c'
const tile = (paper: string) => `<svg viewBox="0 0 100 100"><rect x="1" y="1" width="98" height="98" fill="${paper}" data-role="body"/></svg>`
/** A set from outside that draws every concept as one tile of `paper`, with the papers it had before. */
const comes = (id: string, paper: string, former: string[] = []): (() => void) => {
  setFormerFills(id, former)
  return registerShapeTheme({ id, name: 'Look', description: '' }, {}, () => tile(paper))
}
/** "Ticket to merged pull request" drawn in the set as it stands now, under an id of its own. */
const drawnIn = (set: string, id: string): ArchDocument => ({ ...applyShapeTheme(loadSample('ticket-to-pull-request')!, set), id })
/** The shapes the set itself draws (AWS's own picture is no paper of the set's). */
const ofSet = (doc: ArchDocument, set: string) => Object.values(doc.nodes).filter((node) => node.art?.startsWith(`${set}/`) && !isOfficialArt(node.art))
const fills = (doc: ArchDocument, set: string): string[] => ofSet(doc, set).map((node) => node.style.fill)
const plate = (): HTMLElement | null => document.querySelector('[data-icons-repaint]')
const button = (name: string): HTMLButtonElement => [...plate()!.querySelectorAll('button')].find((one) => one.textContent === name)!
/** The plate is loaded with the first offer: wait until it has been drawn (or taken down). */
const drawn = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
}

let backs: (() => void)[] = []
beforeAll(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // The plate's own chunk is read before any test waits for it: how long that takes is the machine's, not the plate's.
  await import('./paperPlateHost')
  startPaperOffer()
})
afterEach(() => {
  for (const back of backs.splice(0)) back()
  useDoc.getState().setDocument(loadSample('tiny')!)
  useUI.getState().setShowUI(true)
})

describe('the shapes that wear a former paper of their set', () => {
  it('are those whose colour the set gave in an earlier state: a colour a person chose is none, nor is the present paper', () => {
    const id = 'x-repaint-pure'
    backs.push(comes(id, BLUE))
    const doc = drawnIn(id, 'pure')
    const shapes = fills(doc, id).length
    expect(shapes).toBeGreaterThan(5)
    expect(wearingFormerPaper(doc)).toBe(0)

    // The paper changes: the set is given back and taken in with the green one, and says the blue it had.
    backs.pop()!()
    backs.push(comes(id, GREEN, [BLUE]))
    const [first] = ofSet(doc, id)
    const chosen: ArchDocument = { ...doc, nodes: { ...doc.nodes, [first.id]: { ...first, style: { ...first.style, fill: '#ff00aa' } } } }
    expect(wearingFormerPaper(chosen)).toBe(shapes - 1)

    const painted = structuredClone(chosen)
    repaint(painted)
    expect(fills(painted, id).filter((fill) => fill === GREEN)).toHaveLength(shapes - 1)
    expect(painted.nodes[first.id].style.fill).toBe('#ff00aa')
    expect(wearingFormerPaper(painted)).toBe(0)
  })

  it('are counted in the diagrams inside shapes too, and only in the set the drawing is in', () => {
    const id = 'x-repaint-inner'
    backs.push(comes(id, GREEN, [BLUE]))
    const doc = drawnIn(id, 'inner')
    const [first] = ofSet(doc, id)
    const old = { ...first, style: { ...first.style, fill: BLUE } }
    const inner = { id: 'g1', name: 'Inside', layers: doc.layers, groundLayerId: doc.groundLayerId, nodes: { [old.id]: old }, edges: {}, views: [] }
    const withInner: ArchDocument = { ...doc, diagrams: { g1: inner } }
    expect(wearingFormerPaper(withInner)).toBe(1)
    expect(wearingFormerPaper(applyShapeTheme(withInner, 'notation'))).toBe(0)
  })
})

describe('the plate that offers "Repaint this drawing"', () => {
  it('stands when a drawing is opened that wears a former paper, says how many shapes, and repaints them in ONE undo step', async () => {
    const id = 'x-repaint-plate'
    backs.push(comes(id, BLUE))
    const doc = drawnIn(id, 'plate')
    const shapes = fills(doc, id).length
    act(() => useDoc.getState().setDocument(doc))
    await drawn()
    expect(plate()).toBeNull()

    // The set's paper changes while the drawing is open: the plate offers at the change.
    act(() => {
      backs.pop()!()
      backs.push(comes(id, GREEN, [BLUE]))
    })
    await drawn()
    expect(plate()?.textContent).toContain(`${shapes} shapes of this drawing still have an earlier paper of Look.`)

    const steps = useDoc.getState().past.length
    act(() => button('Repaint this drawing').click())
    await drawn()
    expect(fills(useDoc.getState().doc, id)).toEqual(Array.from({ length: shapes }, () => GREEN))
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect(plate()).toBeNull()

    // Ctrl+Z is the drawing's: the blue is back, and so is the offer.
    act(() => useDoc.getState().undo())
    await drawn()
    expect(fills(useDoc.getState().doc, id)).toEqual(Array.from({ length: shapes }, () => BLUE))
    expect(plate()).not.toBeNull()
  })

  it('goes at "Not now" and stays away for that drawing; another drawing that wears a former paper is offered', async () => {
    const id = 'x-repaint-not-now'
    backs.push(comes(id, BLUE))
    const doc = drawnIn(id, 'not-now')
    backs.pop()!()
    backs.push(comes(id, GREEN, [BLUE]))
    act(() => useDoc.getState().setDocument(doc))
    await drawn()
    expect(plate()).not.toBeNull()

    act(() => button('Not now').click())
    await drawn()
    expect(plate()).toBeNull()
    act(() => useDoc.getState().updateSettings({ gridSize: 25 }))
    await drawn()
    expect(plate()).toBeNull()

    act(() => useDoc.getState().setDocument({ ...doc, id: 'another' }))
    await drawn()
    expect(plate()).not.toBeNull()
  })

  it('is offered anew after "Not now" once the set\'s paper changes again: an answer covers the change it was given for', async () => {
    const id = 'x-repaint-again'
    backs.push(comes(id, BLUE))
    const doc = drawnIn(id, 'again')
    backs.pop()!()
    backs.push(comes(id, GREEN, [BLUE]))
    act(() => useDoc.getState().setDocument(doc))
    await drawn()
    act(() => button('Not now').click())
    await drawn()
    expect(plate()).toBeNull()

    // The set goes and comes as it was (switched off and on): the same offer, and it is answered.
    act(() => {
      backs.pop()!()
      backs.push(comes(id, GREEN, [BLUE]))
    })
    await drawn()
    expect(plate()).toBeNull()

    // Its paper changes again: the set has had one paper more, and the repaint is another one.
    act(() => {
      backs.pop()!()
      backs.push(comes(id, RED, [BLUE, GREEN]))
    })
    await drawn()
    expect(plate()?.textContent).toContain('still have an earlier paper of Look.')
  })

  it('is not drawn while the interface is hidden (presenting, a picture with no interface), and is back with it', async () => {
    const id = 'x-repaint-hidden'
    backs.push(comes(id, BLUE))
    const doc = drawnIn(id, 'hidden')
    backs.pop()!()
    backs.push(comes(id, GREEN, [BLUE]))
    act(() => useDoc.getState().setDocument(doc))
    await drawn()
    expect(plate()).not.toBeNull()

    act(() => useUI.getState().setShowUI(false))
    expect(plate()).toBeNull()
    act(() => useUI.getState().setShowUI(true))
    expect(plate()).not.toBeNull()
  })

  it('names a set that was taken out as the choosers do, not by its id', async () => {
    const id = 'x-repaint-taken-out'
    backs.push(comes(id, BLUE))
    const doc = drawnIn(id, 'taken-out')
    backs.pop()!()
    const giveBack = comes(id, GREEN, [BLUE])
    act(() => useDoc.getState().setDocument(doc))
    await drawn()
    expect(plate()?.textContent).toContain('an earlier paper of Look.')

    // Taken out: the set rests in the registry and the shelf says what it was called.
    act(() => {
      giveBack()
      setKnown([], [{ id, kind: 'icons', name: 'Look', accepted: true }])
    })
    await drawn()
    expect(plate()?.textContent).toContain('an earlier paper of Look.')
    act(() => setKnown([]))
  })
})
