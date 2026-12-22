// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNode } from '../../../model/defaults'
import { drawing, storeys } from '../../../model/testing/drawing'
import type { ArchDocument, ID } from '../../../model/types'
import { aReaderLooks } from '../../../scene/readersStage'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { HOVER_DELAY } from '../../../ui/kit/Tooltip'
import type { ScreenRect } from '../../../ui/inspector/anchor'
import { FROM_EDGE, UNDER_THE_BAR } from './cardPlace'
import { cardSays } from './cardSays'
import { HOLDS, ShapeCard } from './shapeCard'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

/** Where the shapes stand in the frame, for want of a stage, and what runs after each picture of it. */
const stage = vi.hoisted(() => ({ box: null as ScreenRect | null, afterPicture: new Set<() => void>() }))
vi.mock('./shapeInFrame', () => ({ shapeInFrame: () => stage.box }))
vi.mock('@react-three/fiber', () => ({
  addAfterEffect: (run: () => void) => {
    stage.afterPicture.add(run)
    return () => stage.afterPicture.delete(run)
  },
}))

let root: Root

/** The card over a frame of this size, with this drawing on its stage. */
function mounted(doc: ArchDocument, frame = { width: 760, height: 480 }): void {
  Object.assign(window, { innerWidth: frame.width, innerHeight: frame.height })
  useDoc.getState().setDocument(doc)
  root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<ShapeCard />))
}

const happens = (kind: string, more: object = {}, at: EventTarget = document.documentElement): void => act(() => void at.dispatchEvent(Object.assign(new Event(kind, { bubbles: true }), more)))
const mouseMoves = (): void => happens('pointermove', { pointerType: 'mouse', buttons: 0 })
const stageLights = (shape: ID | null): void => act(() => useUI.setState({ hoveredNodeId: shape }))
const waits = (ms: number): void => act(() => void vi.advanceTimersByTime(ms))
/** A mouse comes to rest on a shape, for as long as the card waits. */
function restsOn(shape: ID): void {
  mouseMoves()
  stageLights(shape)
  waits(HOVER_DELAY)
}

const region = () => document.querySelector<HTMLElement>('[aria-live]')
const card = () => document.querySelector<HTMLElement>('[data-card="shape"]')
/** The texts of the card, each as its element holds it. */
const lines = () => [...(card()?.children ?? [])].map((line) => line.textContent)

beforeEach(() => {
  vi.useFakeTimers()
  stage.box = { left: 300, top: 200, right: 380, bottom: 260 }
  stage.afterPicture.clear()
  useUI.setState({ hoveredNodeId: null })
})
afterEach(() => {
  act(() => root.unmount())
  vi.useRealTimers()
  document.body.replaceChildren()
})

describe('the card of a shape of an embedded diagram', () => {
  it('is not there on a stage that is not a reader’s', () => {
    mounted(drawing(['kiln'], []))
    restsOn('kiln')
    expect([region(), card()]).toEqual([null, null])
    aReaderLooks()
  })

  it('comes once a mouse has rested on a shape for the wait of the app, and not a moment before', () => {
    mounted(drawing(['kiln'], []))
    mouseMoves()
    stageLights('kiln')
    waits(HOVER_DELAY - 1)
    const before = card()
    waits(1)
    expect([before, lines()]).toEqual([null, ['kiln']])
  })

  it('says what the function of the card answers, to the letter: the name, the kind and its sentence, the state, and the diagram inside with its count', () => {
    const doc = storeys()
    doc.nodes.door = { ...createNode({ id: 'door', layerId: doc.layers[0].id, concept: 'gateway', label: 'Loading door' }), state: 'planned' }
    mounted(doc)
    restsOn('door')
    const door = cardSays(doc, 'door')
    expect(lines()).toEqual([door?.name, door?.kind, door?.sentence, door?.state])
    expect(lines()).toEqual(['Loading door', expect.stringMatching(/./), expect.stringMatching(/./), 'State: planned'])
    stageLights('b')
    waits(HOVER_DELAY)
    expect(lines()).toEqual([cardSays(doc, 'b')?.name, `${HOLDS}: Inside b · 1 shape`])
  })

  it('writes the name of a stranger as text and as the function cuts it: no markup is made of it, no mark turns it, 10,000 letters are few', () => {
    const [less, more, turn] = [0x3c, 0x3e, 0x202e].map((mark) => String.fromCodePoint(mark))
    const hostile = `${less}img src=x onerror=alert(1)${more}${less}b${more}bold${turn}`
    const doc = drawing(['kiln', 'long'], [])
    doc.nodes.kiln = { ...doc.nodes.kiln, label: hostile }
    doc.nodes.long = { ...doc.nodes.long, label: 'k'.repeat(10_000) }
    mounted(doc)
    restsOn('kiln')
    expect(lines()).toEqual([cardSays(doc, 'kiln')?.name])
    expect([card()?.querySelector('img, b'), card()?.textContent?.includes(turn), card()?.textContent?.includes(`${less}b${more}`)]).toEqual([null, false, true])
    stageLights('long')
    waits(HOVER_DELAY)
    expect(lines()).toEqual([cardSays(doc, 'long')?.name])
    expect(card()?.textContent?.length).toBeLessThan(200)
  })

  it('goes when the pointer leaves the shape, and comes for the next shape after a rest of its own', () => {
    mounted(drawing(['kiln', 'glaze'], []))
    restsOn('kiln')
    stageLights(null)
    const left = card()
    stageLights('glaze')
    const atOnce = card()
    waits(HOVER_DELAY)
    expect([left, atOnce, lines()]).toEqual([null, null, ['glaze']])
  })

  it.each([
    ['the pointer leaves the frame', () => happens('pointerleave')],
    ['a button is pressed', () => happens('pointerdown', { pointerType: 'mouse' }, document.body)],
    ['a key is pressed', () => happens('keydown', {}, window)],
  ])('goes when %s, and stays away until the mouse moves again with no button held', (_, goes) => {
    mounted(drawing(['kiln'], []))
    restsOn('kiln')
    goes()
    const gone = card()
    waits(HOVER_DELAY * 4)
    const stillGone = card()
    happens('pointermove', { pointerType: 'mouse', buttons: 1 })
    waits(HOVER_DELAY)
    const whileHeld = card()
    mouseMoves()
    waits(HOVER_DELAY)
    expect([gone, stillGone, whileHeld, lines()]).toEqual([null, null, null, ['kiln']])
  })

  it('goes at a turn of the wheel and at a move of the view, and comes again after a new rest where the shape is still pointed at', () => {
    mounted(drawing(['kiln'], []))
    restsOn('kiln')
    happens('wheel', {}, document.body)
    const afterWheel = card()
    waits(HOVER_DELAY)
    const again = lines()
    stage.box = { left: 310, top: 200, right: 390, bottom: 260 }
    act(() => stage.afterPicture.forEach((run) => run()))
    const afterMove = card()
    waits(HOVER_DELAY)
    expect([afterWheel, again, afterMove, lines()]).toEqual([null, ['kiln'], null, ['kiln']])
  })

  it('stays where a picture is drawn and the shape has not moved', () => {
    mounted(drawing(['kiln'], []))
    restsOn('kiln')
    act(() => stage.afterPicture.forEach((run) => run()))
    expect(lines()).toEqual(['kiln'])
  })

  it('never comes for a finger: a touch lights a shape and no card follows, however long it rests', () => {
    mounted(drawing(['kiln'], []))
    happens('pointermove', { pointerType: 'touch', buttons: 0 })
    happens('pointerdown', { pointerType: 'touch' }, document.body)
    stageLights('kiln')
    waits(HOVER_DELAY * 4)
    const byTouch = card()
    restsOn('kiln')
    happens('pointerdown', { pointerType: 'touch' }, document.body)
    expect([byTouch, card()]).toEqual([null, null])
  })

  it('is not there in a frame too small for it, nor for a shape that the camera does not see', () => {
    mounted(drawing(['kiln'], []), { width: 320, height: 240 })
    restsOn('kiln')
    expect(card()).toBeNull()
    act(() => root.unmount())
    stage.box = null
    mounted(drawing(['kiln'], []))
    restsOn('kiln')
    expect(card()?.style.visibility).toBe('hidden')
  })

  it('stands in the corner nearest to its shape, under the bar, and is drawn only there', () => {
    mounted(drawing(['kiln'], []))
    stage.box = { left: 500, top: 70, right: 580, bottom: 130 }
    restsOn('kiln')
    const { top, right, left, bottom, visibility } = card()?.style ?? {}
    expect([top, right, left, bottom, visibility]).toEqual([`${UNDER_THE_BAR}px`, `${FROM_EDGE}px`, '', '', ''])
  })

  it('takes no pointer and no keyboard, and tells a screen reader what it says without haste', () => {
    mounted(drawing(['kiln'], []))
    restsOn('kiln')
    expect([region()?.style.pointerEvents, region()?.getAttribute('aria-live'), card()?.style.pointerEvents]).toEqual(['none', 'polite', ''])
    expect(region()?.querySelector('a, button, input, select, textarea, [tabindex], [href], [contenteditable]')).toBeNull()
    expect(region()?.contains(card())).toBe(true)
  })
})
