// @vitest-environment jsdom
import { act, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EDIT_LABEL } from '../../../commands/renameWords'
import { REVERSE_TITLE } from '../../../commands/reverseConnectors'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import { LOOP_LOGICS, LOOP_WORD, NOTHING_SAID } from '../../../model/loopLogic'
import type { ArchDocument, ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useSelectedEdges } from '../../../store/selectors'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { Toolbar } from '../../kit'
import { BOTH_ENDS, CONNECTOR_DASHES, CONNECTOR_PATH } from '../options'
import { ConnectorTools } from './ConnectorTools'

/**
 * The button "Loop" of the floating toolbar, wired to the real stores in a DOM without layout: there on a loop
 * alone, its three rows with their icons, and what a choice lays.
 */

function sample(): ArchDocument {
  const doc = createDocument('Loop button test')
  doc.settings.shapeTheme = 'classic'
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', x: 0, z: 0, label: 'Tests' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 400, z: 0, label: 'Merge' })
  doc.edges.loop = createEdge({ id: 'loop', source: 'a', target: 'a' })
  doc.edges.again = createEdge({ id: 'again', source: 'b', target: 'b' })
  doc.edges.line = createEdge({ id: 'line', source: 'a', target: 'b' })
  return doc
}

function Bar() {
  const edges = useSelectedEdges()
  const ids = useMemo(() => edges.map((e) => e.id), [edges])
  if (edges.length === 0) return null
  return (
    <Toolbar aria-label="Selection">
      <ConnectorTools edges={edges} ids={ids} away="top" />
    </Toolbar>
  )
}

let host: HTMLDivElement
let root: Root
let stopSync: () => void

/** What the bar of a connector between two shapes has, in its order. */
const EIGHT = ['Line colour: Auto', CONNECTOR_PATH, CONNECTOR_DASHES, 'Arrowheads', BOTH_ENDS, REVERSE_TITLE, EDIT_LABEL, 'Delete']

const logicOf = (id: ID) => useDoc.getState().doc.edges[id].logic
const pastLength = () => useDoc.getState().past.length
const select = (edgeIds: ID[]) => act(() => useUI.getState().select({ edgeIds }))
const barButtons = () => [...host.querySelectorAll<HTMLButtonElement>('button')]
const nameOf = (button: HTMLButtonElement) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? ''
const names = () => barButtons().map(nameOf)
const groups = () => [...host.querySelectorAll('[role="group"]')].map((group) => group.getAttribute('aria-label'))
const press = (el: HTMLElement | null | undefined) => {
  if (!el) throw new Error('Nothing to press')
  act(() => el.click())
}
/** Opens the list of the button "Loop". */
const openLoop = () => press(barButtons().find((button) => nameOf(button) === LOOP_WORD))
/** The rows of the open list (it is drawn outside the bar, at the end of the page). */
const rows = () => [...document.querySelectorAll<HTMLElement>('.k-menu__item')]
const wordsOf = (row: HTMLElement) => row.querySelector('.k-menu__label')?.textContent ?? ''
const ticked = () => rows().filter((row) => row.getAttribute('aria-checked') === 'true').map(wordsOf)
const row = (words: string) => rows().find((each) => wordsOf(each) === words)

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView ??= () => {}
  useDoc.getState().setDocument(sample())
  useUI.setState({
    appMode: 'basic',
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: useDoc.getState().doc.layers[0].id,
    editing: null,
    diagramTransition: null,
  })
  stopSync = startStoreSync()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Bar />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stopSync()
})

describe('the button "Logic" on the bar of a selected connector', () => {
  it('is not on the bar of a line between two shapes: that bar has the eight it had, in its four groups', () => {
    select(['line'])
    expect(names()).toEqual(EIGHT)
    expect(groups()).toEqual(['Line', 'Direction', 'Text and bend points', 'Actions'])
  })

  it('is one more button on the bar of a loop, in a group of its own after the direction', () => {
    select(['loop'])
    expect(names()).toEqual([...EIGHT.slice(0, 6), LOOP_WORD, ...EIGHT.slice(6)])
    expect(groups()).toEqual(['Line', 'Direction', LOOP_WORD, 'Text and bend points', 'Actions'])
    expect(LOOP_WORD).toBe('Logic')
  })

  it('opens three rows, each with its icon: a kind wears the drawing its loop will wear; on a loop that says nothing "Nothing said" is ticked', () => {
    select(['loop'])
    openLoop()
    expect(rows().map(wordsOf)).toEqual(['While … is true', 'Calls itself', 'Nothing said'])
    expect(rows().map(wordsOf)).toEqual([LOOP_LOGICS.while.words, LOOP_LOGICS.recursive.words, NOTHING_SAID])
    expect(rows().map((each) => each.querySelector('svg.line-sign')?.getAttribute('data-drawing') ?? null)).toEqual([LOOP_LOGICS.while.drawing, LOOP_LOGICS.recursive.drawing, null])
    expect(rows().every((each) => each.querySelector('.k-menu__lead svg') !== null)).toBe(true)
    expect(ticked()).toEqual([NOTHING_SAID])
  })

  it('a row lays its kind on every selected loop in one undo step, and is the one ticked when the list opens again', () => {
    select(['loop', 'again'])
    const steps = pastLength()
    openLoop()
    press(row(LOOP_LOGICS.while.words))
    expect([logicOf('loop'), logicOf('again')]).toEqual(['while', 'while'])
    expect(pastLength()).toBe(steps + 1)
    openLoop()
    expect(ticked()).toEqual([LOOP_LOGICS.while.words])
    press(row(LOOP_LOGICS.recursive.words))
    expect([logicOf('loop'), logicOf('again')]).toEqual(['recursive', 'recursive'])
    act(() => useDoc.getState().undo())
    expect([logicOf('loop'), logicOf('again')]).toEqual(['while', 'while'])
  })

  it('"Nothing said" takes the logic off, and no key is left on the loop', () => {
    act(() => useDoc.getState().updateEdge('loop', { logic: 'recursive' }))
    select(['loop'])
    openLoop()
    expect(ticked()).toEqual([LOOP_LOGICS.recursive.words])
    press(row(NOTHING_SAID))
    expect('logic' in useDoc.getState().doc.edges.loop).toBe(false)
  })

  it('loops that say different things tick no row', () => {
    act(() => useDoc.getState().updateEdge('loop', { logic: 'while' }))
    select(['loop', 'again'])
    openLoop()
    expect(ticked()).toEqual([])
  })

  it('is not on the bar while a line between two shapes is among the selected connectors', () => {
    select(['loop', 'line'])
    expect(names()).not.toContain(LOOP_WORD)
  })
})
