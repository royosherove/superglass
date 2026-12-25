// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NO_TEXT_PLATE } from '../../model/colors'
import { PALETTE } from '../../model/defaults'
import type { EdgeItem, ID } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { click, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { Inspector } from '../Inspector'
import { TEXT_COLOURS } from './connectorBodies'
import { forgetFolds } from './folds'
import { NO_TEXT_BACKGROUND } from './lineTextColours'

let stopSync: () => void = () => {}

const line = (id: ID): EdgeItem => useDoc.getState().doc.edges[id]
const lines = (): ID[] => Object.keys(useDoc.getState().doc.edges).slice(0, 3)
const words = (ids: readonly ID[]): Array<string | undefined> => ids.map((id) => line(id).style.textPlate)
const KEPT = PALETTE[0].color

/** The right bar with these connectors selected. */
function open(ids: readonly ID[], nodeIds: ID[] = []): HTMLElement {
  const bar = mount(<Inspector />)
  act(() => useUI.getState().select({ nodeIds, edgeIds: [...ids] }))
  return bar
}
const buttons = (root: ParentNode): HTMLButtonElement[] => [...root.querySelectorAll<HTMLButtonElement>(`button[aria-label="${NO_TEXT_BACKGROUND}"]`)]
/** The row "Text colours" of the bar. */
const row = (root: HTMLElement): HTMLElement => [...root.querySelectorAll<HTMLElement>('.k-field')].find((field) => field.querySelector('.k-field__label')?.textContent === TEXT_COLOURS)!
const hint = (root: HTMLElement): string | undefined => row(root).querySelector('.k-field__hint')?.textContent ?? undefined
const pressed = (root: HTMLElement): string | null => buttons(root)[0].getAttribute('aria-pressed')
const say = (ids: readonly ID[], textPlate: string | undefined): void => act(() => useDoc.getState().updateEdges(ids, { style: { textPlate } }))

beforeEach(() => {
  prepare()
  forgetFolds()
  useDoc.getState().setDocument(loadSample('ai-software-factory')!)
  useUI.setState({ appMode: 'basic', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
  stopSync = startStoreSync()
})
afterEach(() => {
  unmountAll()
  stopSync()
})

describe('the button "No text background" of the row "Text colours"', () => {
  it('stands once, in that row, as its third control after the two chips', () => {
    const root = open(lines())
    expect(buttons(document.body)).toHaveLength(1)
    const controls = [...row(root).querySelectorAll('button')]
    expect(controls).toHaveLength(3)
    expect(controls[2]).toBe(buttons(root)[0])
  })

  it('is not shown for connectors that are selected together with a shape', () => {
    open(lines(), [Object.keys(useDoc.getState().doc.nodes)[0]])
    expect(buttons(document.body)).toHaveLength(0)
  })

  it.each([
    ['none of the selected connectors says the word', 0, 'false', undefined],
    ['some of them say it', 2, 'false', undefined],
    ['every one of them says it', 3, 'true', NO_TEXT_BACKGROUND],
  ])('while %s: pressed %s, and the row says so under its chips only while it is on', (_, saying, isPressed, said) => {
    const ids = lines()
    say(ids.slice(0, saying), NO_TEXT_PLATE)
    const root = open(ids)
    expect([pressed(root), hint(root)]).toEqual([isPressed, said])
  })

  it('a press lays the word on every selected connector in one step of Undo, and a second press takes it off in one more', () => {
    const ids = lines()
    act(() => useDoc.getState().updateEdges(ids, { style: { textBackground: KEPT } }))
    const root = open(ids)
    const steps = undoSteps()
    click(buttons(root)[0])
    expect([words(ids), pressed(root), undoSteps()]).toEqual([ids.map(() => NO_TEXT_PLATE), 'true', steps + 1])
    click(buttons(root)[0])
    expect([words(ids), pressed(root), undoSteps()]).toEqual([ids.map(() => undefined), 'false', steps + 2])
    expect(ids.map((id) => 'textPlate' in line(id).style)).toEqual(ids.map(() => false))
    // The colour of the plate is the one that was said, through both presses.
    expect(ids.map((id) => line(id).style.textBackground)).toEqual(ids.map(() => KEPT))
    act(() => useDoc.getState().undo())
    expect(words(ids)).toEqual(ids.map(() => NO_TEXT_PLATE))
  })

  it('with the word on some of them, a press lays it on all, in one step of Undo', () => {
    const ids = lines()
    say(ids.slice(0, 1), NO_TEXT_PLATE)
    const root = open(ids)
    const steps = undoSteps()
    click(buttons(root)[0])
    expect([words(ids), undoSteps()]).toEqual([ids.map(() => NO_TEXT_PLATE), steps + 1])
  })

  it('another word that a file says counts as not on, and a press lays none over it', () => {
    const ids = lines()
    say(ids, 'Later-word')
    const root = open(ids)
    expect(pressed(root)).toBe('false')
    click(buttons(root)[0])
    expect(words(ids)).toEqual(ids.map(() => NO_TEXT_PLATE))
  })
})
