import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyLook } from '../look/palette'
import { keptOf, withKept } from '../look/kept'
import { backgroundOf, canvasOf } from '../model/backgroundOf'
import { inkFor } from '../model/colors'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { type CaptureBackground, lendPage } from './capture'

const DUSK = '#1b2a41'
const COAL = '#101418'
const SAND = '#efe6d2'
const stored = () => useDoc.getState().doc
const said = () => stored().settings.background
/** What each diagram inside a shape says under the word, as its entry stands in the store. */
const inside = () => Object.values(stored().diagrams ?? {}).map((entry) => entry.background)

/** A drawing on dusk: a furnace with a dark diagram inside, a store with a light one, and an office whose diagram says no background. */
function forge(): ArchDocument {
  const doc = createDocument('Forge')
  doc.settings.background = DUSK
  const rooms: [string, string | undefined][] = [['furnace', COAL], ['store', SAND], ['office', undefined]]
  doc.diagrams = {}
  for (const [id, background] of rooms) {
    doc.nodes[id] = { ...createNode({ id, layerId: doc.layers[0].id }), explodesTo: `g_${id}` }
    doc.diagrams[`g_${id}`] = { ...newSubDiagram(`Inside ${id}`, `g_${id}`), ...(background && { background }) }
  }
  return doc
}

/** The drawing of the row, as it was before the row began. */
let forgeAgain: ArchDocument
/** Every loan of a row, given back after it: the next row finds none out. */
const loans: (() => void)[] = []
const lend = (mode: CaptureBackground, travels = false): void => lendPage(mode, (giveBack) => loans.push(giveBack), travels)

beforeEach(() => {
  forgeAgain = forge()
  useDoc.getState().setDocument(structuredClone(forgeAgain))
})
afterEach(() => {
  for (const giveBack of loans.splice(0)) giveBack()
  if (useDoc.getState().inGesture()) useDoc.getState().cancel()
})

/** Lends the page of a picture on white, or of a film; answers the giving back. */
function onWhite(travels = false): () => void {
  const back: (() => void)[] = []
  lendPage(
    '#ffffff',
    (giveBack) => {
      back.push(giveBack)
      loans.push(giveBack)
    },
    travels,
  )
  expect(back).toHaveLength(1)
  return back[0]
}

describe('the page that a picture lends the document', () => {
  it('is white for a picture on white, and the giving back leaves the very document that was found', () => {
    const found = stored()
    const giveBack = onWhite()
    expect(said()).toBe('#ffffff')
    giveBack()
    expect(stored()).toBe(found)
    expect(useDoc.getState().dirty).toBe(false)
  })

  it('is laid over the word of every diagram inside a shape that says one, whichever is open, and each gets its own back', () => {
    for (const enter of [null, 'furnace', 'office']) {
      useDoc.getState().setDocument(forge())
      if (enter) useDoc.getState().enterDiagram(enter)
      const before = serializeDocument(stored())
      expect(inside()).toEqual([COAL, SAND, undefined])
      const giveBack = onWhite()
      expect([said(), ...inside()]).toEqual(['#ffffff', '#ffffff', '#ffffff', undefined])
      giveBack()
      expect([said(), ...inside()]).toEqual([DUSK, COAL, SAND, undefined])
      expect(serializeDocument(stored())).toBe(before)
    }
  })

  it.each([
    ['goes into a shape and comes out again', null, true],
    ['goes into a shape and ends there', null, false],
    ['begins inside a shape and comes out', 'furnace', true],
  ] as const)('stays under a film that %s: every word is back after it, with no undo step and no unsaved mark', (_, begins, comesOut) => {
    const state = useDoc.getState
    if (begins) state().enterDiagram(begins)
    const giveBack = onWhite(true)
    if (!begins) state().enterDiagram('furnace')
    expect([stored().openDiagramId, said(), ...inside()]).toEqual(['g_furnace', '#ffffff', '#ffffff', '#ffffff', undefined])
    if (comesOut) state().exitDiagram()
    expect([backgroundOf(stored()), said(), ...inside()]).toEqual(['#ffffff', '#ffffff', '#ffffff', '#ffffff', undefined])
    giveBack()
    expect([said(), ...inside()]).toEqual([DUSK, COAL, SAND, undefined])
    expect([state().past.length, state().dirty, state().inGesture()]).toEqual([0, false, false])
    while (stored().openDiagramId) state().exitDiagram()
    expect(serializeDocument(stored())).toBe(serializeDocument(forgeAgain))
  })

  it.each([false, true])('gives the very document back after a film that stayed where it was (unsaved work before it: %s)', (unsaved) => {
    if (unsaved) useDoc.getState().renameDocument('Forge by the river')
    const { doc, dirty, past, future } = useDoc.getState()
    onWhite(true)()
    expect(stored()).toBe(doc)
    expect([useDoc.getState().dirty, useDoc.getState().past, useDoc.getState().future]).toEqual([dirty, past, future])
    expect(dirty).toBe(unsaved)
  })

  it('goes and every word comes back by its value where a gesture of somebody else stands open', () => {
    const before = serializeDocument(stored())
    useDoc.getState().begin()
    const giveBack = onWhite()
    expect([said(), ...inside()]).toEqual(['#ffffff', '#ffffff', '#ffffff', undefined])
    giveBack()
    expect(useDoc.getState().inGesture()).toBe(true)
    expect(serializeDocument(stored())).toBe(before)
  })

  it('leaves alone what somebody else changed meanwhile: a diagram that is gone stays gone', () => {
    useDoc.getState().begin()
    const giveBack = onWhite()
    useDoc.getState().apply((draft) => {
      delete draft.diagrams?.g_store
    })
    giveBack()
    expect(Object.keys(stored().diagrams ?? {})).toEqual(['g_furnace', 'g_office'])
    expect([said(), ...inside()]).toEqual([DUSK, COAL, undefined])
  })

  it('makes the settings another object while it stands and after it, also where the page has the colour of the document', () => {
    const doc = forge()
    doc.settings.background = '#ffffff'
    useDoc.getState().setDocument(doc)
    useDoc.getState().begin()
    const first = stored().settings
    const giveBack = onWhite()
    const second = stored().settings
    giveBack()
    const third = stored().settings
    expect(new Set([first, second, third]).size).toBe(3)
    expect([second, third]).toEqual([first, first])
  })

  it('is lent after the giving back is laid: the document still says its own background at that moment', () => {
    const atTheLaying: string[] = []
    lendPage('transparent', (giveBack) => {
      loans.push(giveBack)
      atTheLaying.push(said())
    })
    expect([atTheLaying, said()]).toEqual([[DUSK], '#ffffff'])
  })

  it.each(['#ffffff', 'transparent'] as const)('gives a diagram with a dark colour inks that read on %s, and leaves every colour as it was', (mode) => {
    useDoc.getState().enterDiagram('furnace')
    const before = serializeDocument(stored())
    expect(inkFor(backgroundOf(stored()))).toBe(inkFor(COAL))
    lend(mode)
    expect(inkFor(backgroundOf(stored()))).toBe(inkFor('#ffffff'))
    expect(inkFor('#ffffff')).not.toBe(inkFor(COAL))
    loans[0]()
    expect(serializeDocument(stored())).toBe(before)
  })

  it('leaves every colour as it was after a look that was laid and taken off again inside', () => {
    useDoc.getState().enterDiagram('furnace')
    const before = serializeDocument(stored())
    for (const look of ['dark', 'none'] as const) {
      const turn = applyLook(stored(), look, keptOf(stored().settings))
      useDoc.setState({ doc: { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) } })
      onWhite()()
    }
    expect(serializeDocument(stored())).toBe(before)
  })

  it('is lent for a picture on the colour of the document where the open diagram has another', () => {
    useDoc.getState().enterDiagram('furnace')
    lend(DUSK)
    expect([loans.length, backgroundOf(stored()), ...inside()]).toEqual([1, DUSK, DUSK, DUSK, undefined])
  })

  it('stays the colour that the stage shows for a film on it, see-through or asked by its name, that goes into a diagram of another colour', () => {
    for (const [ground, mode] of [[SAND, 'transparent'], [SAND, SAND], [COAL, COAL]] as const) {
      const doc = forge()
      doc.settings.background = ground
      useDoc.getState().setDocument(doc)
      lend(mode, true)
      const seen = [backgroundOf(stored())]
      for (const shape of ['furnace', 'store']) {
        useDoc.getState().enterDiagram(shape)
        seen.push(backgroundOf(stored()))
        useDoc.getState().exitDiagram()
      }
      expect(seen).toEqual([ground, ground, ground])
      for (const giveBack of loans.splice(0)) giveBack()
    }
  })

  it.each(['from inside', 'from outside'])('brings no run and no picture of the document out in a diagram that shows its own colour alone, for a film that begins %s', (from) => {
    const doc = forge()
    Object.assign(doc.settings, { background: '#a08050', backgroundFrom: '#603010', backgroundTo: '#e0d090', backgroundPicture: 'p1' })
    useDoc.getState().setDocument(doc)
    if (from === 'from inside') useDoc.getState().enterDiagram('furnace')
    const settings = stored().settings
    lend('#a08050', true)
    if (from === 'from outside') useDoc.getState().enterDiagram('furnace')
    expect(Object.keys(canvasOf(stored())).filter((word) => word.startsWith('background'))).toEqual(['background'])
    loans[0]()
    expect(stored().settings).toEqual(settings)
  })

  it.each([
    ['the background of the document', 'document', forge],
    ['the very colour that the stage shows, where every diagram has it', DUSK, () => ({ ...forge(), diagrams: undefined })],
    ['see-through, where every diagram is light', 'transparent', () => ({ ...forge(), settings: { ...forge().settings, background: SAND }, diagrams: undefined })],
  ] as const)('is not lent, and nothing is laid, for a picture on %s', (_, mode, made) => {
    useDoc.getState().setDocument(made())
    const own = said()
    const layBack = vi.fn()
    lendPage(mode, layBack)
    expect(layBack).not.toHaveBeenCalled()
    expect([said(), useDoc.getState().inGesture()]).toEqual([own, false])
  })
})
