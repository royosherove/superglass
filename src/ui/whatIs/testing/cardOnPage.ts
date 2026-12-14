import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, vi } from 'vitest'
import { splitDefs } from '../../../commands/meta'
import { registerCommands, runCommand, unregisterCommands } from '../../../commands/registry'
import { createDocument, createNode } from '../../../model/defaults'
import type { ExplanationBlock } from '../../../model/types'
import { readWaitsFrom } from '../../../scene/factory/waitSource'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { UIState } from '../../../store/uiStore'
import { HOVER_DELAY } from '../../kit/Tooltip'
import { chooseCardAppears } from '../../settings/cardAppearsChoices'
import { WhatIsCard } from '../WhatIsCard'

/*
 * What the tests of the card that says what a shape is share: the card on a page without layout and with the
 * clock in hand, a drawing of three shapes (an agent, a box, a text), and the hands of a person as the page and
 * the scene tell of them. One place, so that each file of tests holds one part of what the card does.
 */

/** The head of the agent's card and of the box's, as `says` reads it: the agent is made from Ephemeral agent, the box is a plain outline. */
export const AGENT = ['Coding agent', 'Spins up for one task, then goes away.']
export const BOX = ['A box', '']

let host: HTMLDivElement
let root: Root

export const card = () => document.querySelector<HTMLElement>('.whatis')
/** What the card says: the name at its head and the sentence, '' where it has none; null while there is no card. */
export const says = (): string[] | null => {
  const shown = card()
  return shown ? [shown.querySelector('.whatis__name')?.textContent ?? '', shown.querySelector('.whatis__sentence')?.textContent ?? ''] : null
}
/** What the card says in a person's own words; null where it shows none. */
export const words = (): string | null => card()?.querySelector('.whatis__words')?.textContent ?? null
/** A person's own words, with a strong word and a link. */
export const WORDS: ExplanationBlock[] = [{ block: 'text', runs: [{ text: 'Never', strong: true }, { text: ' merges. ' }, { text: 'The runbook', link: 'https://wiki.example.com/run' }] }]
/** A person's own words with nothing in them to press. */
export const PLAIN_WORDS: ExplanationBlock[] = [{ block: 'text', runs: [{ text: 'Never merges alone.' }] }]
/** Words are written on shapes and connectors of the drawing: one explanation, shown by each of them. */
export const explain = (nodeIds: string[], edgeIds: string[] = [], blocks = WORDS) => act(() => useDoc.getState().explain(nodeIds, edgeIds, { id: 'x_words', blocks }))
/** The scene says what is under the pointer, as it does when the pointer or the drawing moves. */
export const sceneSays = (nodeId: string | null) => act(() => useUI.getState().setHovered({ nodeId }))
let pointerX = 0
/** The hand moves the pointer onto a shape, or onto none. */
export const pointAt = (nodeId: string | null) => {
  act(() => void window.dispatchEvent(new MouseEvent('pointermove', { clientX: (pointerX += 10), clientY: 40 })))
  sceneSays(nodeId)
}
export const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
export const rest = () => wait(HOVER_DELAY)
export const onWindow = (event: Event) => act(() => void window.dispatchEvent(event))
export const now = (patch: Partial<UIState>) => act(() => useUI.setState(patch))

/** Tab, as far as the card hears of it: the command ran and one shape is selected. */
const WALK = splitDefs([{ id: 'select.next', title: 'Select the next shape', group: 'Select', run: () => useUI.setState({ selection: { nodeIds: ['box'], edgeIds: [] } }) }])
export const walk = () => act(() => void runCommand('select.next'))

const AT_REST: Partial<UIState> = {
  appMode: 'factory',
  diagramTransition: null,
  hoveredNodeId: null,
  hoveredEdgeId: null,
  selection: { nodeIds: [], edgeIds: [] },
  tool: 'select',
  gesture: null,
  editing: null,
  dialog: null,
  exporting: false,
  presenting: false,
  waitCard: null,
}

/** Puts the card on the page before every test of the file that calls this, and takes everything away after it. */
export function theCardOnAPage(): void {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.useFakeTimers()
    // Every file's card stands beside its shape, where it stood before a card had a corner; a file that holds the corner chooses it.
    chooseCardAppears('beside')
    registerCommands(WALK)
    const doc = createDocument()
    const layerId = doc.layers[0].id
    doc.nodes = {
      agent: createNode({ id: 'agent', layerId, concept: 'ephemeral-agent', label: 'Coding agent' }),
      box: createNode({ id: 'box', layerId, kind: 'box', label: 'A box' }),
      words: createNode({ id: 'words', layerId, kind: 'text', label: 'Some words' }),
    }
    useDoc.setState({ doc })
    useUI.setState(AT_REST)
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root.render(createElement(WhatIsCard)))
  })

  afterEach(() => {
    // A look the scene was asked for is not left waiting for a frame that never comes.
    act(() => void vi.runOnlyPendingTimers())
    act(() => root.unmount())
    host.remove()
    vi.useRealTimers()
    readWaitsFrom(null)
    unregisterCommands(WALK.map((command) => command.id))
    useUI.setState(AT_REST)
    useDoc.setState({ doc: createDocument() })
  })
}
