// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../../../model/defaults'
import { roleChanges } from '../../../../factory/build'
import { outcomeSign } from '../../../../factory/words/lineSigns'
import { connectDefaults, resolveEdgeFactory, resolveNodeFactory } from '../../../../model/factory'
import type { ArchDocument, EdgeItem, ID } from '../../../../model/types'
import { FACTORY_LIMITS, parseDocument, serializeDocument } from '../../../../model/validate'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { USUAL_FOR_ALL } from '../buildWords'
import { callWaitsSentence } from '../../../../factory/words/callWaits'
import { ANY_WAY, connectorRows, keepWords, READ_FROM_DRAWING, readConnectors, weighing, weightAmong, whenWords } from './connectorRows'
import { ConnectorRunSections } from './ConnectorRunSections'
import { resetFolds } from './fieldParts'
import { OUTCOME_NAME_RULE } from './fields'

/**
 * "In a run" for connectors (docs/design/ai-factory-build.md, 3.4 and 7.6), with the real document store and
 * the real reading of a drawing: every row for every role, a role chosen and put back, an outcome typed, the
 * share beside a sibling, what a call carries, several connectors at once. Each edit is one undo step.
 */

/**
 * A small factory with one connector of every reading: Coding agent hands work to CI pipeline, which hands it
 * on to CI fixer and to Production; the agent calls LLM gateway, Memory (a store) and Traces (a record), uses
 * Cloud computer, and has a relation to a zone.
 */
function sample(): ArchDocument {
  const doc = createDocument('Connectors')
  const layer = doc.layers[0].id
  const shape = (id: ID, concept: string, label: string, x: number, z: number) => {
    doc.nodes[id] = createNode({ id, layerId: layer, concept, label, x, z })
  }
  shape('agent', 'agent', 'Coding agent', 0, 0)
  shape('ci', 'ci-pipeline', 'CI pipeline', 300, 0)
  shape('fixer', 'ci-fixer-agent', 'CI fixer', 600, 0)
  shape('gateway', 'llm-gateway', 'LLM gateway', 0, 300)
  shape('memory', 'long-term-memory', 'Memory', 300, 300)
  shape('traces', 'traces', 'Traces', 600, 300)
  shape('computer', 'computer', 'Cloud computer', 900, 300)
  shape('zone', 'boundary', 'Team', 0, 600)
  doc.nodes.prod = createNode({ id: 'prod', layerId: layer, kind: 'box', label: 'Production', x: 600, z: -300 })
  const connect = (id: ID, source: ID, target: ID) => {
    doc.edges[id] = createEdge({ id, source, target })
  }
  connect('toCi', 'agent', 'ci')
  connect('toFixer', 'ci', 'fixer')
  connect('toProd', 'ci', 'prod')
  connect('toGateway', 'agent', 'gateway')
  connect('toMemory', 'agent', 'memory')
  connect('toTraces', 'agent', 'traces')
  connect('toComputer', 'agent', 'computer')
  connect('toZone', 'agent', 'zone')
  return doc
}

let host: HTMLDivElement
let root: Root

const doc = () => useDoc.getState().doc
const edge = (id: ID): EdgeItem => doc().edges[id]
const steps = () => useDoc.getState().past.length
const undo = () => act(() => useDoc.getState().undo())

function show(...edgeIds: ID[]): void {
  act(() => root.render(<ConnectorRunSections key={edgeIds.join(' ')} edgeIds={edgeIds} />))
}

const rows = () => [...host.querySelectorAll<HTMLElement>('.bf-row')]
const labels = () => rows().map((row) => row.querySelector('.k-field__label')?.textContent)
const row = (label: string) => rows().find((each) => each.querySelector('.k-field__label')?.textContent === label)!
const isOwnRow = (label: string) => row(label).classList.contains('is-own') && row(label).querySelector('.bf-dot') !== null
const role = () => host.querySelector('[role="radiogroup"][aria-label="This is"] [aria-checked="true"]')?.textContent ?? null
const sentence = () => row('This is').querySelector('.k-field__hint .bc-sentence')?.textContent
/** The muted line under the sentence of "This is", or null when a role is stored. */
const readLine = () => row('This is').querySelector('.k-field__hint .bc-read')?.textContent ?? null
const radio = (name: string) => [...host.querySelectorAll<HTMLElement>('[role="radiogroup"][aria-label="This is"] [role="radio"]')].find((each) => each.textContent === name)!
const back = (label: string) => row(label).querySelector<HTMLButtonElement>('.bf-row__back button')

function click(el: Element | null | undefined): void {
  if (!el) throw new Error('nothing to click')
  act(() => (el as HTMLElement).click())
}

function press(el: Element, key: string): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
}

/** Types into a controlled input the way React expects to hear about it. */
function type(input: HTMLInputElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => input.focus())
  act(() => {
    setValue?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function enter(input: HTMLInputElement, text: string): void {
  type(input, text)
  press(input, 'Enter')
}

const chooseRole = (name: string) =>
  click([...host.querySelectorAll('[role="radiogroup"][aria-label="This is"] [role="radio"]')].find((each) => each.textContent === name))

/** Opens the list of a select and gives its entries. */
function openList(select: Element | null | undefined): HTMLElement[] {
  click(select)
  return [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
}

function choose(select: Element | null | undefined, text: string): void {
  const option = openList(select).find((each) => each.querySelector('.k-menu__label')?.textContent === text)
  if (!option) throw new Error(`no entry "${text}"`)
  click(option)
}

const whenSelect = () => row('When').querySelector('[role="combobox"]')
const carriesSelect = () => row('Carries').querySelector('[role="combobox"]')
const unfoldMore = () => click(host.querySelector('[data-build-fold="connector-more"] button'))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // jsdom lays nothing out: an open list has nothing to scroll into view.
  Element.prototype.scrollIntoView ??= () => {}
  useDoc.getState().setDocument(sample())
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, editing: null })
  resetFolds()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('what the drawing says each connector is', () => {
  it('reads one connector of every kind from the drawing, and stores nothing', () => {
    const reading = (id: ID) => resolveEdgeFactory(doc(), edge(id)).role
    expect(['toCi', 'toFixer', 'toGateway', 'toMemory', 'toTraces', 'toComputer', 'toZone'].map(reading)).toEqual([
      'flow',
      'flow',
      'call',
      'call',
      'call',
      'uses',
      'link',
    ])
    expect(Object.values(doc().edges).every((each) => each.factory === undefined)).toBe(true)
  })
})

describe('the rows of each role', () => {
  it('a hand-off: what it is in grey with its sentence, then When, Takes only and Carries, and nothing behind "More"', () => {
    show('toCi')
    expect(host.querySelector('[data-build-run]')).toBe(host.firstElementChild)
    expect(labels()).toEqual(['This is', 'When', 'Takes only', 'Carries'])
    expect(role()).toBe('Hand-off')
    expect(row('This is').classList.contains('is-usual')).toBe(true)
    expect(row('This is').querySelector('.bf-dot')).toBeNull()
    expect(sentence()).toBe('A hand-off: the work travels on to CI pipeline.')
    expect(whenSelect()?.textContent).toContain(ANY_WAY)
    expect(carriesSelect()?.textContent).toContain('What it was')
    expect(host.querySelector('[data-build-fold]')).toBeNull()
  })

  it('a hand-off beside another for the same outcome also leads with its share', () => {
    show('toFixer')
    expect(labels()).toEqual(['This is', 'When', 'Takes only', 'Share', 'Carries'])
    expect(row('Share').textContent).toContain('in 2, 50%')
  })

  it('a call: Times, Carries and "Frees its place while it waits" lead, "How often" waits behind "More"', () => {
    show('toGateway')
    expect(labels()).toEqual(['This is', 'Times', 'Carries', 'Frees its place while it waits'])
    expect(role()).toBe('Call')
    expect(sentence()).toBe('A call: Coding agent asks LLM gateway and waits for the answer. The work stays at Coding agent.')
    expect(row('Times').textContent).toContain('in one visit')
    unfoldMore()
    expect(labels()).toEqual(['This is', 'Times', 'Carries', 'Frees its place while it waits', 'How often'])
    expect(row('How often').textContent).toBe('How oftenInof visits')
    expect(row('How often').querySelector<HTMLInputElement>('input')?.value).toBe('100%')
  })

  it('a use and a relation say what they are and have no rows', () => {
    show('toComputer')
    expect(labels()).toEqual(['This is'])
    expect(role()).toBe('Uses')
    expect(sentence()).toBe('A use: while it works, Coding agent holds one of Cloud computer.')
    show('toZone')
    expect(labels()).toEqual(['This is'])
    expect(role()).toBe('Relation')
    expect(sentence()).toBe('A relation: nothing travels. It only says that Coding agent has to do with Team.')
  })

  it('has the rows the fields module gives every other view', () => {
    const of = (id: ID) => connectorRows(readConnectors(doc(), [id])!)
    expect(of('toCi')).toEqual({ lead: ['when', 'only', 'carries'], more: [] })
    expect(of('toFixer')).toEqual({ lead: ['when', 'only', 'share', 'carries'], more: [] })
    expect(of('toGateway')).toEqual({ lead: ['times', 'carries', 'parks'], more: ['often'] })
    expect(of('toComputer')).toEqual({ lead: [], more: [] })
    expect(of('toZone')).toEqual({ lead: [], more: [] })
  })
})

describe('"This is"', () => {
  it('stores the role that is chosen, in ink with the dot, gives the connector that look, and is one undo step', () => {
    show('toCi')
    const before = steps()
    chooseRole('Call')
    expect(edge('toCi').factory).toEqual({ role: 'call' })
    expect(edge('toCi').style.width).toBe(1.75)
    expect(role()).toBe('Call')
    expect(isOwnRow('This is')).toBe(true)
    expect(sentence()).toBe('A call: Coding agent asks CI pipeline and waits for the answer. The work stays at Coding agent.')
    expect(labels()).toEqual(['This is', 'Times', 'Carries', 'Frees its place while it waits'])
    expect(steps()).toBe(before + 1)
    undo()
    expect(edge('toCi').factory).toBeUndefined()
    expect(role()).toBe('Hand-off')
  })

  it('stores what the drawing already said when that is chosen: from then on it is the person\'s', () => {
    show('toGateway')
    chooseRole('Uses')
    chooseRole('Call')
    expect(edge('toGateway').factory).toEqual({ role: 'call' })
    expect(isOwnRow('This is')).toBe(true)
  })

  it('"Use the usual" takes the stored role away, with its look and its fields, in one undo step', () => {
    show('toCi')
    chooseRole('Call')
    enter(row('Times').querySelector('input')!, '8')
    expect(edge('toCi').factory).toEqual({ role: 'call', times: 8 })
    const before = steps()
    expect(back('This is')?.getAttribute('aria-label')).toBe('Use the usual: a hand-off')
    click(back('This is'))
    expect(edge('toCi').factory).toBeUndefined()
    expect(edge('toCi').style.width).toBe(sample().edges.toCi.style.width)
    expect(role()).toBe('Hand-off')
    expect(row('This is').classList.contains('is-usual')).toBe(true)
    expect(steps()).toBe(before + 1)
  })

  it('drops what a hand-off asked for when it becomes a call', () => {
    show('toFixer')
    choose(whenSelect(), 'It ends as failed')
    expect(edge('toFixer').factory).toEqual({ on: 'failed' })
    chooseRole('Call')
    expect(edge('toFixer').factory).toEqual({ role: 'call' })
    expect(JSON.stringify(doc().edges.toFixer)).not.toContain('"on"')
  })

  it('leaves a look of the person\'s own alone', () => {
    act(() => useDoc.getState().updateEdge('toCi', { style: { dash: 'dashed', width: 5 } }))
    show('toCi')
    chooseRole('Call')
    expect(edge('toCi').style.dash).toBe('dashed')
    expect(edge('toCi').style.width).toBe(5)
  })

  it('a hand-off made a call lets go of the label "When" gave it, with what it asked for', () => {
    show('toFixer')
    choose(whenSelect(), 'It ends as failed')
    expect(edge('toFixer').label).toBe('failed')
    const before = steps()
    chooseRole('Call')
    expect(edge('toFixer').factory).toEqual({ role: 'call' })
    expect(edge('toFixer').label).toBe('')
    expect(steps()).toBe(before + 1)
    undo()
    expect(edge('toFixer').factory).toEqual({ on: 'failed' })
    expect(edge('toFixer').label).toBe('failed')
  })

  it('a label of the person\'s own stays when a hand-off becomes something else', () => {
    act(() => useDoc.getState().updateEdge('toFixer', { label: 'red build', factory: { on: 'failed' } }))
    show('toFixer')
    chooseRole('Relation')
    expect(edge('toFixer').factory).toEqual({ role: 'link' })
    expect(edge('toFixer').label).toBe('red build')
  })

  it('"Use the usual" on what it is lets go of that label too', () => {
    // Stored as a hand-off for "failed" where the drawing says a call.
    act(() => useDoc.getState().updateEdge('toGateway', { label: 'failed', factory: { role: 'flow', on: 'failed' } }))
    show('toGateway')
    click(back('This is'))
    expect(edge('toGateway').factory).toBeUndefined()
    expect(edge('toGateway').label).toBe('')
  })
})

/**
 * "This is", read or chosen (docs/design/ai-factory-spec.md, 8.4, and check 6 of its section 16): a connector is
 * drawn from Lead agent to Inbox, read as a call, made a use, and two undos take first the choice and then the
 * connector away. The connector is made as the Connect tool makes it (`connectShapes` in
 * src/scene/interaction/create.ts): the model's `connectDefaults` laid over what `addEdge` is given, one edit.
 */
describe('"This is", read or chosen', () => {
  /** Draws a connector between two shapes as the Connect tool does in AI factory. Its id. */
  function draw(source: ID, target: ID): ID {
    const input = { source, target }
    const made = createEdge(input)
    const given = connectDefaults({ ...doc(), edges: { ...doc().edges, [made.id]: made } }, made)
    let id: ID | null = null
    act(() => {
      id = useDoc.getState().addEdge({ ...input, ...given })
    })
    if (id === null) throw new Error('no connector was made')
    return id
  }

  beforeEach(() => {
    act(() => {
      const layer = doc().layers[0].id
      useDoc.getState().apply((draft) => {
        draft.nodes.lead = createNode({ id: 'lead', layerId: layer, concept: 'agent', label: 'Lead agent', x: 0, z: -600 })
        draft.nodes.inbox = createNode({ id: 'inbox', layerId: layer, concept: 'inbox', label: 'Inbox', x: 300, z: -600 })
      })
    })
  })

  it('drawn: thin, a call, with nothing stored; the lit segment and the sentence are muted and the line says "Read from the drawing."', () => {
    const before = steps()
    const id = draw('lead', 'inbox')
    expect(steps()).toBe(before + 1)
    expect(edge(id).factory).toBeUndefined()
    expect(edge(id).style).toMatchObject({ dash: 'solid', width: 1.75, arrowEnd: 'arrow', arrowStart: 'none' })
    show(id)
    expect(role()).toBe('Call')
    expect(row('This is').classList.contains('is-usual')).toBe(true)
    expect(row('This is').querySelector('.bf-dot')).toBeNull()
    expect(back('This is')).toBeNull()
    expect(sentence()).toBe('A call: Lead agent asks Inbox and waits for the answer. The work stays at Lead agent.')
    expect(READ_FROM_DRAWING).toBe('Read from the drawing.')
    expect(readLine()).toBe('Read from the drawing.')
    // The line stands under the sentence, in the same hint: one paragraph the control is described by.
    expect(row('This is').querySelector('.k-field__hint')?.textContent).toBe(
      'A call: Lead agent asks Inbox and waits for the answer. The work stays at Lead agent.Read from the drawing.',
    )
  })

  it('"Uses" chosen: stored, dashed with a dot at its end, in ink with the dot, and the line is gone', () => {
    const id = draw('lead', 'inbox')
    show(id)
    const before = steps()
    chooseRole('Uses')
    expect(steps()).toBe(before + 1)
    expect(edge(id).factory).toEqual({ role: 'uses' })
    expect(edge(id).style).toMatchObject({ dash: 'dashed', arrowEnd: 'dot', arrowStart: 'none' })
    expect(role()).toBe('Uses')
    expect(isOwnRow('This is')).toBe(true)
    expect(sentence()).toBe('A use: while it works, Lead agent holds one of Inbox.')
    expect(readLine()).toBeNull()
  })

  it('Mod+Z after the choice: as it was drawn, a call that is read from the drawing', () => {
    const id = draw('lead', 'inbox')
    const drawn = structuredClone(edge(id))
    show(id)
    chooseRole('Uses')
    undo()
    expect(edge(id)).toEqual(drawn)
    expect(role()).toBe('Call')
    expect(row('This is').classList.contains('is-usual')).toBe(true)
    expect(readLine()).toBe('Read from the drawing.')
  })

  it('Mod+Z once more: the connector is gone, and so are its rows', () => {
    const start = steps()
    const id = draw('lead', 'inbox')
    show(id)
    chooseRole('Uses')
    expect(steps()).toBe(start + 2)
    undo()
    undo()
    expect(steps()).toBe(start)
    expect(edge(id)).toBeUndefined()
    expect(host.querySelector('[data-build-run]')).toBeNull()
  })

  it('a press on the lit segment keeps what the drawing says: stored, in ink, no line, one undo step', () => {
    const id = draw('lead', 'inbox')
    const drawn = structuredClone(edge(id))
    show(id)
    const before = steps()
    chooseRole('Call')
    expect(steps()).toBe(before + 1)
    expect(edge(id).factory).toEqual({ role: 'call' })
    // Its look and everything else are as drawn: only the role is new.
    expect({ ...edge(id), factory: undefined }).toEqual({ ...drawn, factory: undefined })
    expect(role()).toBe('Call')
    expect(isOwnRow('This is')).toBe(true)
    expect(readLine()).toBeNull()
    // Pressed again it is the role it has: no step.
    chooseRole('Call')
    expect(steps()).toBe(before + 1)
    undo()
    expect(edge(id)).toEqual(drawn)
    expect(readLine()).toBe('Read from the drawing.')
  })

  it('"Use the usual" takes a kept role away again, and the line is back', () => {
    const id = draw('lead', 'inbox')
    show(id)
    chooseRole('Call')
    const before = steps()
    expect(back('This is')?.getAttribute('aria-label')).toBe('Use the usual: a call')
    click(back('This is'))
    expect(steps()).toBe(before + 1)
    expect(edge(id).factory).toBeUndefined()
    expect(row('This is').classList.contains('is-usual')).toBe(true)
    expect(readLine()).toBe('Read from the drawing.')
  })

  it('"Use the usual" takes the look of the connectors that read otherwise along, in the same undo step', () => {
    // A ticket, an agent, a gateway and a model drawn left to right, each connector with the look it is made with.
    const line = createDocument('A line')
    const layerId = line.layers[0].id
    const shapes: Array<[ID, string]> = [
      ['ticket', 'new-ticket'],
      ['agent', 'ephemeral-agent'],
      ['gateway', 'llm-gateway'],
      ['model', 'bedrock'],
    ]
    shapes.forEach(([id, concept], column) => {
      line.nodes[id] = createNode({ id, concept, layerId, x: column * 240, z: 0 })
    })
    for (const [id, source, target] of [
      ['a', 'ticket', 'agent'],
      ['b', 'agent', 'gateway'],
      ['c', 'gateway', 'model'],
    ]) {
      const made = createEdge({ id, source, target })
      line.edges[id] = made
      line.edges[id] = { ...made, ...connectDefaults(line, made) }
    }
    act(() => useDoc.getState().setDocument(line))
    const roles = () => ['a', 'b', 'c'].map((id) => resolveEdgeFactory(doc(), edge(id)).role)
    expect(roles()).toEqual(['flow', 'call', 'call'])
    const asCall = edge('b').style.width
    // The call into the model is said to be a hand-off: the call into the gateway reads as one too, and looks it.
    act(() => {
      const { begin, commit, updateEdge } = useDoc.getState()
      begin()
      for (const [id, patch] of Object.entries(roleChanges(doc(), ['c'], 'flow'))) updateEdge(id, patch)
      commit()
    })
    expect(roles()).toEqual(['flow', 'flow', 'flow'])
    const asHandOff = edge('b').style.width
    expect(asHandOff).not.toBe(asCall)
    show('c')
    const before = steps()
    click(back('This is'))
    expect(edge('c').factory).toBeUndefined()
    expect(roles()).toEqual(['flow', 'call', 'call'])
    // The connector before it is a call again, and no longer looks like a hand-off.
    expect(edge('b').style.width).toBe(asCall)
    expect(steps()).toBe(before + 1)
    undo()
    expect(edge('c').factory).toEqual({ role: 'flow' })
    expect(edge('b').style.width).toBe(asHandOff)
  })

  it('the lit segment says what a press on it does while the role is read, and nothing once it is stored', () => {
    expect([keepWords('flow'), keepWords('call'), keepWords('uses'), keepWords('link')]).toEqual([
      'Keep it a hand-off',
      'Keep it a call',
      'Keep it a use',
      'Keep it a relation',
    ])
    const id = draw('lead', 'inbox')
    vi.useFakeTimers()
    try {
      show(id)
      const tips = () => [...document.querySelectorAll('[role="tooltip"]')].map((tip) => tip.textContent)
      const hover = (el: Element, type: 'pointerover' | 'pointerout') => {
        const event = new MouseEvent(type, { bubbles: true })
        Object.defineProperty(event, 'pointerType', { value: 'mouse' })
        act(() => void el.dispatchEvent(event))
        act(() => void vi.advanceTimersByTime(600))
      }
      hover(radio('Call'), 'pointerover')
      expect(tips()).toEqual(['Keep it a call'])
      hover(radio('Call'), 'pointerout')
      // The others have no tooltip in the panel: their words say what they are.
      hover(radio('Uses'), 'pointerover')
      expect(tips()).toEqual([])
      hover(radio('Uses'), 'pointerout')
      chooseRole('Call')
      hover(radio('Call'), 'pointerover')
      expect(tips()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('several connectors that all read the same: the line stands until one of them is kept', () => {
    show('toGateway', 'toMemory')
    expect(role()).toBe('Call')
    expect(readLine()).toBe('Read from the drawing.')
    const before = steps()
    chooseRole('Call')
    expect(steps()).toBe(before + 1)
    expect(edge('toGateway').factory).toEqual({ role: 'call' })
    expect(edge('toMemory').factory).toEqual({ role: 'call' })
    expect(readLine()).toBeNull()
    expect(isOwnRow('This is')).toBe(true)
  })

  it('connectors of two roles, none stored: nothing is lit, and the line still says where the reading comes from', () => {
    show('toCi', 'toGateway')
    expect(role()).toBeNull()
    expect(sentence()).toBe('Mixed: 1 hand-off, 1 call.')
    expect(readLine()).toBe('Read from the drawing.')
    // With one of them stored the row is the person's, in ink.
    act(() => useDoc.getState().updateEdge('toCi', { factory: { role: 'flow' } }))
    expect(readLine()).toBeNull()
    expect(isOwnRow('This is')).toBe(true)
  })
})

describe('a connector at a shape that takes no part in a run', () => {
  it('says that nothing travels when it is made more than a relation, and has no rows', () => {
    show('toZone')
    expect(sentence()).toBe('A relation: nothing travels. It only says that Coding agent has to do with Team.')
    for (const name of ['Hand-off', 'Call', 'Uses']) {
      chooseRole(name)
      expect(role()).toBe(name)
      expect(isOwnRow('This is')).toBe(true)
      expect(sentence()).toBe('Team takes no part in a run, so nothing travels here: in a run this is a relation.')
      expect(labels()).toEqual(['This is'])
    }
    click(back('This is'))
    expect(edge('toZone').factory).toBeUndefined()
    expect(sentence()).toBe('A relation: nothing travels. It only says that Coding agent has to do with Team.')
  })

  it('says so for a role that was stored before the shape was left out of runs', () => {
    act(() => useDoc.getState().updateEdge('toFixer', { factory: { on: 'failed' } }))
    act(() => useDoc.getState().updateNode('fixer', { factory: { role: 'none' } }))
    show('toFixer')
    expect(role()).toBe('Relation')
    act(() => useDoc.getState().updateEdge('toFixer', { factory: { role: 'flow' } }))
    expect(role()).toBe('Hand-off')
    expect(sentence()).toBe('CI fixer takes no part in a run, so nothing travels here: in a run this is a relation.')
    expect(labels()).toEqual(['This is'])
    // Once the shape takes part again the hand-off is what it was said to be, with its rows.
    act(() => useDoc.getState().updateNode('fixer', { factory: { role: undefined } }))
    expect(sentence()).toBe('A hand-off: the work travels on to CI fixer.')
    expect(labels()).toEqual(['This is', 'When', 'Takes only', 'Carries'])
  })

  it('says how many of several it is true of', () => {
    act(() => useDoc.getState().updateEdge('toZone', { factory: { role: 'flow' } }))
    show('toCi', 'toZone')
    expect(sentence()).toBe('2 hand-offs: the work travels on along each. Nothing travels along 1 of them: a shape at one end takes no part in a run.')
    expect(labels()).toEqual(['This is'])
  })
})

describe('"When"', () => {
  it('says an outcome by its name after "as": "It ends as changed", where the outcome by itself reads "sent back with changes"', () => {
    expect(whenWords('')).toBe(ANY_WAY)
    expect(whenWords('failed')).toBe('It ends as failed')
    expect(whenWords('changed')).toBe('It ends as changed')
    expect(whenWords('gaveUp')).toBe('It ends as gave up')
  })

  it('offers any way, then each outcome of the shape the connector leaves', () => {
    show('toFixer')
    const entries = openList(whenSelect()).map((each) => each.querySelector('.k-menu__label')?.textContent)
    expect(entries).toEqual([ANY_WAY, 'It ends as passed', 'It ends as failed', 'Another way…'])
  })

  it('each outcome wears the icon its line will wear on the stage, "any way" and "Another way…" none, and the closed list the icon of the way chosen', () => {
    show('toFixer')
    const worn = (within: Element | null | undefined) => within?.querySelector<SVGElement>('.line-sign')?.dataset.drawing
    expect(worn(whenSelect())).toBeUndefined()
    const entries = openList(whenSelect())
    expect(entries.map(worn)).toEqual([undefined, outcomeSign('passed').glyph, outcomeSign('failed').glyph, undefined])
    click(entries[2])
    expect(worn(whenSelect())).toBe(outcomeSign('failed').glyph)
  })

  it('asks for an outcome, keeps the label in step, in one undo step, and "Use the usual" puts it back', () => {
    show('toFixer')
    const before = steps()
    choose(whenSelect(), 'It ends as failed')
    expect(edge('toFixer').factory).toEqual({ on: 'failed' })
    expect(edge('toFixer').label).toBe('failed')
    expect(isOwnRow('When')).toBe(true)
    expect(steps()).toBe(before + 1)
    click(back('When'))
    expect(edge('toFixer').factory).toBeUndefined()
    expect(edge('toFixer').label).toBe('')
    expect(steps()).toBe(before + 2)
  })

  it('adds a typed outcome to the shape at 10% and asks for it, in one undo step', () => {
    show('toFixer')
    const before = steps()
    choose(whenSelect(), 'Another way…')
    const box = row('When').querySelector<HTMLInputElement>('input')!
    expect(document.activeElement).toBe(box)
    enter(box, 'escalated')
    const outcomes = doc().nodes.ci.factory?.outcomes ?? {}
    expect(Object.keys(outcomes)).toEqual(['passed', 'failed', 'escalated'])
    expect(outcomes.escalated).toBeCloseTo(0.1)
    expect(Object.values(outcomes).reduce((sum, share) => sum + share, 0)).toBeCloseTo(1)
    expect(edge('toFixer').factory).toEqual({ on: 'escalated' })
    expect(edge('toFixer').label).toBe('escalated')
    expect(whenSelect()?.textContent).toContain('It ends as escalated')
    expect(row('When').querySelector('input')).toBeNull()
    // The keyboard stays in the row: on the list the name was added to.
    expect(document.activeElement).toBe(whenSelect())
    expect(steps()).toBe(before + 1)
    undo()
    expect(doc().nodes.ci.factory).toBeUndefined()
    expect(edge('toFixer').factory).toBeUndefined()
  })

  it('gives a shape that always ended as done its first outcome, taken from "done"', () => {
    show('toCi')
    choose(whenSelect(), 'Another way…')
    enter(row('When').querySelector<HTMLInputElement>('input')!, 'stuck')
    expect(doc().nodes.agent.factory?.outcomes).toEqual({ done: 0.9, stuck: 0.1 })
    expect(edge('toCi').factory).toEqual({ on: 'stuck' })
  })

  it('takes a name the shape has, however it is capitalised, as that outcome', () => {
    show('toFixer')
    choose(whenSelect(), 'Another way…')
    enter(row('When').querySelector<HTMLInputElement>('input')!, 'Failed')
    expect(doc().nodes.ci.factory).toBeUndefined()
    expect(edge('toFixer').factory).toEqual({ on: 'failed' })
  })

  it('refuses a name an outcome cannot have, and says why', () => {
    show('toFixer')
    const before = steps()
    choose(whenSelect(), 'Another way…')
    const box = row('When').querySelector<HTMLInputElement>('input')!
    enter(box, '2 fast!')
    expect(row('When').textContent).toContain(OUTCOME_NAME_RULE)
    expect(box.getAttribute('aria-invalid')).toBe('true')
    expect(steps()).toBe(before)
    expect(edge('toFixer').factory).toBeUndefined()
  })

  it('refuses a ninth way for a shape to end', () => {
    const eight = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((name) => [name, 1 / 8]))
    act(() => useDoc.getState().updateNode('ci', { factory: { outcomes: eight } }))
    show('toFixer')
    choose(whenSelect(), 'Another way…')
    enter(row('When').querySelector<HTMLInputElement>('input')!, 'ninth')
    expect(row('When').textContent).toContain(`A shape can end in ${FACTORY_LIMITS.outcomes} ways at most.`)
    expect(Object.keys(doc().nodes.ci.factory?.outcomes ?? {})).toHaveLength(8)
    expect(edge('toFixer').factory).toBeUndefined()
  })

  it('Esc in the box drops what was typed', () => {
    show('toFixer')
    const before = steps()
    choose(whenSelect(), 'Another way…')
    const box = row('When').querySelector<HTMLInputElement>('input')!
    type(box, 'escalated')
    press(box, 'Escape')
    act(() => box.blur())
    expect(row('When').querySelector('input')).toBeNull()
    expect(steps()).toBe(before)
  })
})

/**
 * "Share" is a weight (docs/design/ai-factory-spec.md, 8.4): what is typed is stored on
 * this connector as typed, from 0 to 100, and no sibling is rewritten; beside it its part among the hand-offs
 * for the same outcome.
 */
describe('"Share"', () => {
  const box = () => row('Share').querySelector<HTMLInputElement>('input')!

  it('reads what is stored as the weight, and 1 where nothing is', () => {
    const weights = (shares: Record<ID, number>) => {
      act(() => {
        for (const [id, share] of Object.entries(shares)) useDoc.getState().updateEdge(id, { factory: { share } })
      })
      return weighing(doc(), edge('toFixer'))
    }
    expect(weighing(doc(), edge('toFixer'))).toMatchObject({ weights: [1, 1], own: [false, false] })
    expect(weights({ toFixer: 0.5 })).toMatchObject({ weights: [0.5, 1], own: [true, false] })
    expect(weights({ toFixer: 0 })).toMatchObject({ weights: [0, 1], own: [true, false] })
    // Both stored: each weighs what it has, and each is the person's own.
    expect(weights({ toFixer: 1, toProd: 0.5 })).toMatchObject({ weights: [1, 0.5], own: [true, true] })
    expect(weights({ toFixer: 30, toProd: 70 })).toMatchObject({ weights: [30, 70], own: [true, true] })
    expect(weightAmong(doc(), edge('toFixer'))).toMatchObject({ weight: 30, total: 100, share: 0.3 })
    expect(weights({ toFixer: 0, toProd: 0 })).toMatchObject({ weights: [0, 0], own: [true, true] })
    expect(weightAmong(doc(), edge('toFixer'))).toMatchObject({ weight: 0, total: 0, share: 0 })
  })

  it('a hand-off with a weight from Basic weighs that until a share is set', () => {
    act(() => useDoc.getState().updateEdge('toProd', { flow: { weight: 3 } }))
    expect(weighing(doc(), edge('toFixer'))).toMatchObject({ weights: [1, 3], own: [false, false] })
    show('toProd')
    expect(box().value).toBe('3')
    expect(row('Share').textContent).toContain('in 4, 75%')
    expect(row('Share').classList.contains('is-usual')).toBe(true)
    enter(box(), '1')
    expect(edge('toProd').factory).toEqual({ share: 1 })
    expect(back('Share')?.getAttribute('aria-label')).toBe('Use the usual: 3')
  })

  it('stores what is typed on this connector as typed, beside its part, in one undo step', () => {
    show('toFixer')
    const before = steps()
    expect(box().value).toBe('1')
    enter(box(), '3')
    expect(edge('toFixer').factory).toEqual({ share: 3 })
    expect(row('Share').textContent).toContain('in 4, 75%')
    expect(isOwnRow('Share')).toBe(true)
    expect(steps()).toBe(before + 1)
    const { weight, total } = weightAmong(doc(), edge('toFixer'))
    expect([weight, total]).toEqual([3, 4])
    undo()
    expect(edge('toFixer').factory).toBeUndefined()
  })

  it('rewrites no sibling: the other hand-off has nothing stored, and reads its smaller part in grey', () => {
    show('toFixer')
    enter(box(), '3')
    expect(edge('toProd').factory).toBeUndefined()
    expect(edge('toProd')).toEqual(sample().edges.toProd)
    show('toProd')
    expect(row('Share').textContent).toContain('in 4, 25%')
    expect(box().value).toBe('1')
    // Nobody touched it: grey, no dot, no button, and nothing here to put back.
    expect(row('Share').classList.contains('is-usual')).toBe(true)
    expect(row('Share').querySelector('.bf-dot')).toBeNull()
    expect(back('Share')).toBeNull()
    expect(host.querySelector<HTMLButtonElement>(`button[aria-label="${USUAL_FOR_ALL}"]`)?.disabled).toBe(true)
  })

  it('a sibling that has a share of its own keeps it to the last digit', () => {
    act(() => useDoc.getState().updateEdge('toProd', { factory: { share: 0.333 } }))
    show('toFixer')
    enter(box(), '2')
    expect(edge('toFixer').factory).toEqual({ share: 2 })
    expect(edge('toProd').factory).toEqual({ share: 0.333 })
  })

  it('keeps a part of one as it is typed, and holds a weight to 0 and to 100', () => {
    show('toFixer')
    enter(box(), '0.333')
    expect(edge('toFixer').factory).toEqual({ share: 0.333 })
    expect(row('Share').textContent).toContain('in 1.33, 25%')
    enter(box(), '250')
    expect(edge('toFixer').factory).toEqual({ share: FACTORY_LIMITS.weight })
    expect(FACTORY_LIMITS.weight).toBe(100)
    // What is no weight is not read (it was stored as 6, as 20 and as 0, and the hand-off took no work any more).
    const before = steps()
    for (const text of ['-4', '6m', '20 min', 'abc']) {
      enter(box(), text)
      expect(edge('toFixer').factory, text).toEqual({ share: FACTORY_LIMITS.weight })
    }
    expect(steps()).toBe(before)
    enter(box(), '0')
    expect(edge('toFixer').factory).toEqual({ share: 0 })
    expect(row('Share').textContent).toContain('in 1, 0%')
    expect(edge('toProd').factory).toBeUndefined()
  })

  it('a usual weight typed again as it stands is the person\'s own', () => {
    show('toFixer')
    expect(box().value).toBe('1')
    enter(box(), '1')
    expect(edge('toFixer').factory).toEqual({ share: 1 })
    expect(row('Share').classList.contains('is-own')).toBe(true)
  })

  it('"Use the usual" takes this connector\'s share away, in one undo step, and touches no other', () => {
    act(() => useDoc.getState().updateEdge('toProd', { factory: { share: 2 } }))
    show('toFixer')
    enter(box(), '6')
    const before = steps()
    expect(back('Share')?.getAttribute('aria-label')).toBe('Use the usual: 1')
    click(back('Share'))
    expect(edge('toFixer').factory).toBeUndefined()
    expect(edge('toProd').factory).toEqual({ share: 2 })
    expect(row('Share').textContent).toContain('in 3, 33%')
    expect(row('Share').classList.contains('is-usual')).toBe(true)
    expect(steps()).toBe(before + 1)
    undo()
    expect(edge('toFixer').factory).toEqual({ share: 6 })
  })

  it('three hand-offs: each weighs its own number, and one put back leaves the others', () => {
    // A third hand-off out of CI pipeline, beside the ones to CI fixer and to Production.
    act(() =>
      useDoc.getState().apply((draft) => {
        draft.edges.toAgent = createEdge({ id: 'toAgent', source: 'ci', target: 'agent' })
      }),
    )
    show('toProd')
    enter(box(), '2')
    show('toFixer')
    enter(box(), '6')
    expect(weighing(doc(), edge('toFixer'))).toMatchObject({ weights: [6, 2, 1], own: [true, true, false] })
    expect(row('Share').textContent).toContain('in 9, 67%')
    click(back('Share'))
    expect(weighing(doc(), edge('toFixer'))).toMatchObject({ weights: [1, 2, 1], own: [false, true, false] })
    expect(row('Share').textContent).toContain('in 4, 25%')
    expect(row('Share').classList.contains('is-usual')).toBe(true)
    show('toProd')
    expect(isOwnRow('Share')).toBe(true)
    click(back('Share'))
    for (const id of ['toFixer', 'toProd', 'toAgent']) expect(edge(id).factory?.share).toBeUndefined()
  })

  it('a weight typed back to 1 is still the person\'s own', () => {
    show('toFixer')
    enter(box(), '3')
    enter(box(), '1')
    expect(edge('toFixer').factory).toEqual({ share: 1 })
    expect(edge('toProd').factory).toBeUndefined()
    expect(isOwnRow('Share')).toBe(true)
    expect(row('Share').textContent).toContain('in 2, 50%')
  })

  it('the button at the head of the section takes the weight with the rest, in one undo step, and leaves the sibling\'s own', () => {
    const all = () => host.querySelector<HTMLButtonElement>(`button[aria-label="${USUAL_FOR_ALL}"]`)!
    act(() => useDoc.getState().updateEdge('toProd', { factory: { share: 2 } }))
    show('toFixer')
    enter(box(), '3')
    const before = steps()
    click(all())
    expect(edge('toFixer').factory).toBeUndefined()
    expect(edge('toProd').factory).toEqual({ share: 2 })
    expect(steps()).toBe(before + 1)
    undo()
    expect(edge('toFixer').factory).toEqual({ share: 3 })
  })

  it('a hand-off that is taken for another outcome leaves its weight behind, and the others are as they were', () => {
    show('toFixer')
    enter(box(), '3')
    const before = steps()
    choose(whenSelect(), 'It ends as failed')
    expect(edge('toFixer').factory).toEqual({ on: 'failed' })
    expect(edge('toProd').factory).toBeUndefined()
    expect(labels()).toEqual(['This is', 'When', 'Takes only', 'Carries'])
    expect(steps()).toBe(before + 1)
    undo()
    expect(edge('toFixer').factory).toEqual({ share: 3 })
    expect(edge('toProd').factory).toBeUndefined()
  })

  it('is not weighed against a hand-off for another outcome', () => {
    act(() => useDoc.getState().updateEdge('toProd', { factory: { on: 'passed' } }))
    show('toFixer')
    expect(labels()).toEqual(['This is', 'When', 'Takes only', 'Carries'])
  })

  it('a held arrow is one undo step, and still no sibling is rewritten', () => {
    show('toFixer')
    const before = steps()
    act(() => box().focus())
    for (let press = 0; press < 3; press++) {
      act(() => void box().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })))
    }
    act(() => void box().dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowUp', bubbles: true, cancelable: true })))
    expect(edge('toFixer').factory).toEqual({ share: 4 })
    expect(edge('toProd').factory).toBeUndefined()
    expect(useDoc.getState().inGesture()).toBe(false)
    expect(steps()).toBe(before + 1)
  })
})

/** "Takes only" (docs/design/ai-factory-spec.md, 8.4): the one kind of work a hand-off takes, after "When". */
describe('"Takes only"', () => {
  const onlySelect = () => row('Takes only').querySelector('[role="combobox"]')

  it('is a hand-off\'s row, after "When": a call, a use and a relation have none', () => {
    show('toCi')
    expect(labels().indexOf('Takes only')).toBe(labels().indexOf('When') + 1)
    for (const id of ['toGateway', 'toComputer', 'toZone']) {
      show(id)
      expect(labels()).not.toContain('Takes only')
    }
  })

  it('offers "Any kind of work" first, which is the usual, then every kind', () => {
    show('toCi')
    expect(onlySelect()?.textContent).toContain('Any kind of work')
    expect(row('Takes only').classList.contains('is-usual')).toBe(true)
    const entries = openList(onlySelect()).map((each) => each.querySelector('.k-menu__label')?.textContent)
    expect(entries[0]).toBe('Any kind of work')
    expect(entries).toContain('pull request')
    expect(entries.slice(1)).toHaveLength(doc().factory?.kinds?.length ?? 0 + entries.length - 1)
  })

  it('a kind that is chosen is stored, in ink with the dot, in one undo step', () => {
    show('toCi')
    const before = steps()
    choose(onlySelect(), 'pull request')
    expect(edge('toCi').factory).toEqual({ only: 'pull-request' })
    expect(resolveEdgeFactory(doc(), edge('toCi')).only).toBe('pull-request')
    expect(isOwnRow('Takes only')).toBe(true)
    expect(onlySelect()?.textContent).toContain('pull request')
    expect(steps()).toBe(before + 1)
    undo()
    expect(edge('toCi').factory).toBeUndefined()
  })

  it('"Use the usual" stores nothing again, and so does choosing "Any kind of work"', () => {
    show('toCi')
    choose(onlySelect(), 'pull request')
    expect(back('Takes only')?.getAttribute('aria-label')).toBe('Use the usual: any kind of work')
    const before = steps()
    click(back('Takes only'))
    expect(edge('toCi').factory).toBeUndefined()
    expect(JSON.stringify(edge('toCi'))).not.toContain('"only"')
    expect(row('Takes only').classList.contains('is-usual')).toBe(true)
    expect(steps()).toBe(before + 1)
    choose(onlySelect(), 'pull request')
    choose(onlySelect(), 'Any kind of work')
    expect(edge('toCi').factory).toBeUndefined()
  })

  it('offers a kind of the document\'s own', () => {
    act(() => useDoc.getState().setWorkKind({ id: 'tax', name: 'tax form', color: '#22d3ee', glyph: 'file' }))
    show('toCi')
    choose(onlySelect(), 'tax form')
    expect(edge('toCi').factory).toEqual({ only: 'tax' })
  })

  it('several hand-offs: "Mixed" where they differ, and one choice goes to all of them in one step', () => {
    act(() => useDoc.getState().updateEdge('toFixer', { factory: { only: 'pull-request' } }))
    show('toFixer', 'toProd')
    expect(onlySelect()?.textContent).toContain('Mixed')
    const before = steps()
    choose(onlySelect(), 'release')
    expect(edge('toFixer').factory).toEqual({ only: 'release' })
    expect(edge('toProd').factory).toEqual({ only: 'release' })
    expect(steps()).toBe(before + 1)
  })
})

describe('"Carries"', () => {
  it('a hand-off carries what the work was, or a kind that is chosen', () => {
    show('toCi')
    const entries = openList(carriesSelect()).map((each) => each.querySelector('.k-menu__label')?.textContent)
    expect(entries[0]).toBe('What it was')
    expect(entries).toContain('pull request')
    click(carriesSelect())
    const before = steps()
    choose(carriesSelect(), 'pull request')
    expect(edge('toCi').factory).toEqual({ carries: 'pull-request' })
    expect(isOwnRow('Carries')).toBe(true)
    expect(steps()).toBe(before + 1)
    click(back('Carries'))
    expect(edge('toCi').factory).toBeUndefined()
  })

  it('a call carries the usual kind for what is called, which leads the list', () => {
    show('toGateway')
    expect(carriesSelect()?.textContent).toContain('model call')
    expect(row('Carries').classList.contains('is-usual')).toBe(true)
    const list = openList(carriesSelect())
    const entries = list.map((each) => each.querySelector('.k-menu__label')?.textContent)
    expect(entries[0]).toBe('model call')
    expect(list[0].textContent).toContain('The usual for LLM gateway')
    expect(list[0].getAttribute('aria-selected')).toBe('true')
    expect(entries).not.toContain('What it was')
    click(carriesSelect())
    choose(carriesSelect(), 'tool call')
    expect(edge('toGateway').factory).toEqual({ carries: 'tool-call' })
  })

  it('the usual kind of a call can be chosen: it is stored, in ink, and "Use the usual" removes it', () => {
    show('toGateway')
    const before = steps()
    // The first entry is what it carries with nothing stored; the kind itself stands among the kinds.
    const own = openList(carriesSelect()).filter((each) => each.querySelector('.k-menu__label')?.textContent === 'model call')
    expect(own).toHaveLength(2)
    click(own[1])
    expect(edge('toGateway').factory).toEqual({ carries: 'model-call' })
    expect(isOwnRow('Carries')).toBe(true)
    expect(carriesSelect()?.textContent).toContain('model call')
    expect(steps()).toBe(before + 1)
    expect(back('Carries')?.getAttribute('aria-label')).toBe('Use the usual: model call')
    click(back('Carries'))
    expect(edge('toGateway').factory).toBeUndefined()
    expect(row('Carries').classList.contains('is-usual')).toBe(true)
  })

  it('"A new kind…" is the last entry: the kind is added and carried in one undo step', () => {
    show('toCi')
    const list = openList(carriesSelect())
    expect(list[list.length - 1].querySelector('.k-menu__label')?.textContent).toBe('A new kind…')
    click(list[list.length - 1])
    const before = steps()
    const box = row('Carries').querySelector<HTMLInputElement>('input')!
    expect(document.activeElement).toBe(box)
    enter(box, ' tax   form ')
    const [kind] = doc().factory?.kinds ?? []
    expect(kind).toMatchObject({ name: 'tax form', glyph: 'tag' })
    expect(edge('toCi').factory).toEqual({ carries: kind.id })
    expect(steps()).toBe(before + 1)
    expect(row('Carries').querySelector('input')).toBeNull()
    expect(carriesSelect()?.textContent).toContain('tax form')
    expect(useUI.getState().toasts.at(-1)?.message).toContain('Added the kind "tax form"')
    undo()
    expect(doc().factory?.kinds ?? []).toEqual([])
    expect(edge('toCi').factory).toBeUndefined()
  })

  it('"A new kind…" with the name of a kind there is means that kind, and Esc adds nothing', () => {
    show('toCi')
    const open = () => {
      const list = openList(carriesSelect())
      click(list[list.length - 1])
      return row('Carries').querySelector<HTMLInputElement>('input')!
    }
    enter(open(), 'Pull Request')
    expect(doc().factory?.kinds ?? []).toEqual([])
    expect(edge('toCi').factory).toEqual({ carries: 'pull-request' })
    const before = steps()
    const box = open()
    type(box, 'ledger')
    press(box, 'Escape')
    act(() => box.blur())
    expect(row('Carries').querySelector('input')).toBeNull()
    expect(steps()).toBe(before)
  })

  it('"A new kind…" is not offered once the document holds all the kinds it may', () => {
    act(() => {
      for (let n = 0; n < FACTORY_LIMITS.kinds; n++) useDoc.getState().setWorkKind({ id: `kind_${n}`, name: `kind ${n}`, color: '#ffd23f', glyph: 'tag' })
    })
    show('toCi')
    const entries = openList(carriesSelect()).map((each) => each.querySelector('.k-menu__label')?.textContent)
    expect(entries).not.toContain('A new kind…')
  })

  it('offers a kind of the document\'s own', () => {
    act(() => useDoc.getState().setWorkKind({ id: 'kind_tax', name: 'tax form', color: '#ffd23f', glyph: 'file' }))
    show('toCi')
    choose(carriesSelect(), 'tax form')
    expect(edge('toCi').factory).toEqual({ carries: 'kind_tax' })
  })

  it('a call into a store reads or writes, as two big choices before the list', () => {
    show('toMemory')
    const choices = () => row('Carries').querySelector('[role="radiogroup"][aria-label="Reads or writes"]')!
    const chosen = () => choices().querySelector('[aria-checked="true"]')?.textContent
    const pick = (name: string) => click([...choices().querySelectorAll('[role="radio"]')].find((each) => each.textContent === name))
    expect(chosen()).toBe('Reads')
    const before = steps()
    pick('Writes')
    expect(edge('toMemory').factory).toEqual({ carries: 'memory' })
    expect(chosen()).toBe('Writes')
    expect(carriesSelect()?.textContent).toContain('memory write')
    expect(steps()).toBe(before + 1)
    pick('Reads')
    expect(edge('toMemory').factory).toEqual({ carries: 'context' })
  })

  it('a call into a record writes a trace until it is said to read', () => {
    show('toTraces')
    const choices = () => row('Carries').querySelector('[role="radiogroup"][aria-label="Reads or writes"]')!
    const chosen = () => choices().querySelector('[aria-checked="true"]')?.textContent
    const pick = (name: string) => click([...choices().querySelectorAll('[role="radio"]')].find((each) => each.textContent === name))
    expect(chosen()).toBe('Writes')
    pick('Reads')
    expect(edge('toTraces').factory).toEqual({ carries: 'context' })
    pick('Writes')
    expect(edge('toTraces').factory).toEqual({ carries: 'trace' })
  })

  it('a call that is not into a store has no such choice', () => {
    show('toGateway')
    expect(row('Carries').querySelector('[role="radiogroup"]')).toBeNull()
  })
})

describe('the rows of a call', () => {
  it('"Times" is typed, held to what a file holds, and put back', () => {
    show('toGateway')
    const box = () => row('Times').querySelector<HTMLInputElement>('input')!
    expect(box().value).toBe('1')
    expect(row('Times').classList.contains('is-usual')).toBe(true)
    const before = steps()
    enter(box(), '8')
    expect(edge('toGateway').factory).toEqual({ times: 8 })
    expect(isOwnRow('Times')).toBe(true)
    expect(steps()).toBe(before + 1)
    enter(box(), '5000')
    expect(edge('toGateway').factory).toEqual({ times: FACTORY_LIMITS.times })
    enter(box(), 'abc')
    expect(edge('toGateway').factory).toEqual({ times: FACTORY_LIMITS.times })
    click(back('Times'))
    expect(edge('toGateway').factory).toBeUndefined()
  })

  it('"How often" is a share of visits', () => {
    show('toGateway')
    unfoldMore()
    enter(row('How often').querySelector<HTMLInputElement>('input')!, '25')
    expect(edge('toGateway').factory).toEqual({ share: 0.25 })
    expect(isOwnRow('How often')).toBe(true)
    enter(row('How often').querySelector<HTMLInputElement>('input')!, '400%')
    expect(edge('toGateway').factory).toEqual({ share: 1 })
  })

  it('a held ↓ in "Times" and a held ↑ in "How often" are one undo step each (the second check)', () => {
    show('toGateway')
    unfoldMore()
    const hold = (box: HTMLInputElement, key: string, presses: number) => {
      act(() => box.focus())
      for (let press = 0; press < presses; press++) act(() => void box.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
      expect(useDoc.getState().inGesture()).toBe(true)
      act(() => void box.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true })))
      expect(useDoc.getState().inGesture()).toBe(false)
    }
    enter(row('Times').querySelector<HTMLInputElement>('input')!, '3')
    let before = steps()
    hold(row('Times').querySelector<HTMLInputElement>('input')!, 'ArrowDown', 3)
    expect(edge('toGateway').factory).toEqual({ times: 0 })
    expect(steps()).toBe(before + 1)
    enter(row('How often').querySelector<HTMLInputElement>('input')!, '50')
    before = steps()
    hold(row('How often').querySelector<HTMLInputElement>('input')!, 'ArrowUp', 4)
    expect(edge('toGateway').factory).toEqual({ times: 0, share: 0.54 })
    expect(steps()).toBe(before + 1)
    undo()
    expect(edge('toGateway').factory).toEqual({ times: 0, share: 0.5 })
  })

  it('"Frees its place while it waits" is a switch, and its hint says what happens whichever way it stands', () => {
    show('toGateway')
    const toggle = () => row('Frees its place while it waits').querySelector<HTMLInputElement>('[role="switch"]')!
    expect(toggle().checked).toBe(false)
    expect(row('Frees its place while it waits').textContent).toContain(callWaitsSentence(false))
    const before = steps()
    click(toggle())
    expect(edge('toGateway').factory).toEqual({ parks: true })
    expect(toggle().checked).toBe(true)
    expect(row('Frees its place while it waits').textContent).toContain(callWaitsSentence(true))
    expect(steps()).toBe(before + 1)
    click(back('Frees its place while it waits'))
    expect(edge('toGateway').factory).toBeUndefined()
  })
})

describe('the button at the head of the section, for everything here', () => {
  const all = () => host.querySelector<HTMLButtonElement>(`button[aria-label="${USUAL_FOR_ALL}"]`)!

  it('is there for a connector with something of the person\'s, and puts all of it back in one undo step', () => {
    show('toGateway')
    expect(all().disabled).toBe(true)
    enter(row('Times').querySelector<HTMLInputElement>('input')!, '8')
    chooseRole('Uses')
    chooseRole('Call')
    click(row('Frees its place while it waits').querySelector('[role="switch"]'))
    expect(edge('toGateway').factory).toEqual({ role: 'call', parks: true })
    expect(all().disabled).toBe(false)
    const before = steps()
    click(all())
    expect(edge('toGateway').factory).toBeUndefined()
    // It is a call by the drawing too, so it keeps the look of one.
    expect(edge('toGateway').style.width).toBe(1.75)
    expect(steps()).toBe(before + 1)
    expect(all().disabled).toBe(true)
  })

  it('leaves the keyboard in the rows when it goes grey under the key that pressed it: on "This is"', () => {
    show('toGateway')
    enter(row('Times').querySelector<HTMLInputElement>('input')!, '8')
    act(() => all().focus())
    press(all(), 'Enter')
    click(all())
    expect(edge('toGateway').factory).toBeUndefined()
    expect(all().disabled).toBe(true)
    expect(document.activeElement).toBe(radio('Call'))
  })

  it('comes after the rows, so that the keyboard reaches the rows first', () => {
    show('toCi')
    const controls = [...host.querySelectorAll('[data-build-run] :is(button, input)')]
    expect(controls.indexOf(all())).toBe(controls.length - 1)
    expect(controls[0].getAttribute('role')).toBe('radio')
  })
})

describe('several connectors', () => {
  it('of two roles: nothing is chosen, the sentence counts them, and they have no rows', () => {
    show('toCi', 'toGateway')
    expect(role()).toBeNull()
    expect(sentence()).toBe('Mixed: 1 hand-off, 1 call.')
    expect(labels()).toEqual(['This is'])
  })

  it('of two roles: one choice makes them all that, in one undo step', () => {
    show('toCi', 'toGateway')
    const before = steps()
    chooseRole('Call')
    expect(edge('toCi').factory).toEqual({ role: 'call' })
    expect(edge('toGateway').factory).toEqual({ role: 'call' })
    expect(sentence()).toBe('2 calls: each asks and waits for the answer. The work stays where it is.')
    expect(labels()).toEqual(['This is', 'Times', 'Carries', 'Frees its place while it waits'])
    expect(steps()).toBe(before + 1)
    undo()
    expect(edge('toCi').factory).toBeUndefined()
    expect(edge('toGateway').factory).toBeUndefined()
  })

  it('of one role: a row reads "Mixed" where they differ, and an edit goes to all of them in one step', () => {
    act(() => useDoc.getState().updateEdge('toGateway', { factory: { times: 4 } }))
    show('toGateway', 'toMemory')
    const box = () => row('Times').querySelector<HTMLInputElement>('input')!
    expect(box().value).toBe('')
    expect(box().placeholder).toBe('Mixed')
    // The two call different things, so what they carry is not one kind either.
    expect(carriesSelect()?.textContent).toContain('Mixed')
    const before = steps()
    enter(box(), '6')
    expect(edge('toGateway').factory).toEqual({ times: 6 })
    expect(edge('toMemory').factory).toEqual({ times: 6 })
    expect(steps()).toBe(before + 1)
    undo()
    expect(edge('toGateway').factory).toEqual({ times: 4 })
    expect(edge('toMemory').factory).toBeUndefined()
  })

  it('hand-offs out of one shape: "When" for all of them, and no share', () => {
    show('toFixer', 'toProd')
    expect(labels()).toEqual(['This is', 'When', 'Takes only', 'Carries'])
    const before = steps()
    choose(whenSelect(), 'It ends as failed')
    expect(edge('toFixer').factory).toEqual({ on: 'failed' })
    expect(edge('toProd').factory).toEqual({ on: 'failed' })
    expect(steps()).toBe(before + 1)
  })
})

describe('what a file holds', () => {
  it('a weight above 1 comes back as it was typed, with nothing repaired and no sibling touched', () => {
    show('toFixer')
    enter(row('Share').querySelector<HTMLInputElement>('input')!, '3')
    enter(row('Share').querySelector<HTMLInputElement>('input')!, '2.5')
    expect(edge('toFixer').factory).toEqual({ share: 2.5 })
    // Written as a file and read again by the validator that reads every file and the browser's own copy.
    const read = parseDocument(serializeDocument(doc()))
    expect(read.repairs).toBe(0)
    expect(read.warnings).toEqual([])
    expect(read.doc.edges.toFixer.factory).toEqual({ share: 2.5 })
    expect(read.doc.edges.toProd.factory).toBeUndefined()
    // The most a weight may be is held here already, so that no file is "repaired" for it.
    enter(row('Share').querySelector<HTMLInputElement>('input')!, '5000')
    expect(edge('toFixer').factory).toEqual({ share: FACTORY_LIMITS.weight })
    expect(parseDocument(serializeDocument(doc())).repairs).toBe(0)
    // A call's "How often" is a share of visits, 0 to 1, in the same file.
    show('toGateway')
    unfoldMore()
    enter(row('How often').querySelector<HTMLInputElement>('input')!, '25')
    const again = parseDocument(serializeDocument(doc()))
    expect(again.repairs).toBe(0)
    expect(again.doc.edges.toGateway.factory).toEqual({ share: 0.25 })
    expect(again.doc.edges.toFixer.factory).toEqual({ share: FACTORY_LIMITS.weight })
  })

  it('nothing a connector is given here is beyond its limits', () => {
    show('toFixer')
    enter(row('Share').querySelector<HTMLInputElement>('input')!, '7')
    choose(whenSelect(), 'Another way…')
    enter(row('When').querySelector<HTMLInputElement>('input')!, 'escalated')
    const outcomes = resolveNodeFactory(doc(), doc().nodes.ci).outcomes
    expect(Object.keys(outcomes).length).toBeLessThanOrEqual(FACTORY_LIMITS.outcomes)
    for (const each of Object.values(doc().edges)) {
      const bag = each.factory ?? {}
      // A call's share is a share of visits; a hand-off's is a weight.
      if (bag.share !== undefined) expect(bag.share >= 0 && bag.share <= (resolveEdgeFactory(doc(), each).role === 'call' ? 1 : FACTORY_LIMITS.weight)).toBe(true)
      if (bag.times !== undefined) expect(bag.times >= 0 && bag.times <= FACTORY_LIMITS.times).toBe(true)
    }
  })
})
