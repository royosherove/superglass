// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands, unregisterCommands } from '../../../../commands/registry'
import { factoryGraph } from '../../../../factory'
import { createDocument, createEdge, createNode, PALETTE } from '../../../../model/defaults'
import { createWhatIf, WORK_KINDS } from '../../../../model/factory'
import type { ArchDocument, ID, WorkKind } from '../../../../model/types'
import { FACTORY_LIMITS, LIMITS, serializeDocument } from '../../../../model/validate'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { SHAPES_SHOW } from '../../shellWords'
import {
  findingsWords,
  freeKindName,
  keepersWords,
  KIND_GLYPHS,
  kindsWords,
  nextKindColor,
  nextKindName,
  officeWith,
  ONLY_EXPLAINS,
  ONLY_EXPLAINS_MEANS,
  removedWords,
  TAKES_PART_TIP,
  takesPartWords,
  usesOfKind,
} from './factoryRows'
import { FactorySections } from './FactorySections'

/**
 * "Factory", with nothing selected (docs/design/ai-factory-build.md, 3.4), with the real stores: the office
 * hours at their limits, a kind of work added, renamed, recoloured, given a glyph and removed while a connector
 * carries it (each one undo step), the line about what takes part, and the way to what there is to fix.
 */

/** Coding agent hands work to CI pipeline, which a Reviewer follows; the agent calls a gateway. A note takes no part. */
function sample(): ArchDocument {
  const doc = createDocument('Factory')
  const layer = doc.layers[0].id
  const shape = (id: ID, concept: string, label: string, x: number) => {
    doc.nodes[id] = createNode({ id, layerId: layer, concept, label, x, z: 0 })
  }
  shape('agent', 'agent', 'Coding agent', 0)
  shape('ci', 'ci-pipeline', 'CI pipeline', 300)
  shape('reviewer', 'reviewer', 'Reviewer', 600)
  shape('gateway', 'llm-gateway', 'LLM gateway', 900)
  doc.nodes.note = createNode({ id: 'note', layerId: layer, kind: 'note', label: 'Remember', x: 0, z: 400 })
  doc.edges.toCi = createEdge({ id: 'toCi', source: 'agent', target: 'ci' })
  doc.edges.toReviewer = createEdge({ id: 'toReviewer', source: 'ci', target: 'reviewer' })
  doc.edges.toGateway = createEdge({ id: 'toGateway', source: 'agent', target: 'gateway' })
  return doc
}

let host: HTMLDivElement
let root: Root

const doc = () => useDoc.getState().doc
const office = () => doc().factory?.office
const kinds = (): WorkKind[] => doc().factory?.kinds ?? []
const steps = () => useDoc.getState().past.length
const undo = () => act(() => useDoc.getState().undo())
const section = () => host.querySelector<HTMLElement>('[data-build-run]')!
const officeRow = () => host.querySelector<HTMLElement>('[data-build-row="office"]')!
const kindsRow = () => host.querySelector<HTMLElement>('[data-build-row="kinds"]')!
const hours = () => [...officeRow().querySelectorAll<HTMLInputElement>('input')]
const weekends = () => host.querySelector<HTMLInputElement>('[role="switch"][aria-label="Weekends too"]')!
const kindRows = () => [...kindsRow().querySelectorAll<HTMLElement>('.bc-kind')]
const button = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find((each) => each.textContent?.startsWith(name))!
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)

function click(el: Element | null | undefined): void {
  if (!el) throw new Error('nothing to click')
  act(() => (el as HTMLElement).click())
}

function press(el: Element, key: string): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
}

function enter(input: HTMLInputElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => input.focus())
  act(() => {
    setValue?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  press(input, 'Enter')
}

function choose(select: Element | null | undefined, text: string): void {
  click(select)
  const option = [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')].find(
    (each) => each.querySelector('.k-menu__label')?.textContent === text,
  )
  if (!option) throw new Error(`no entry "${text}"`)
  click(option)
}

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
  useUI.setState({
    appMode: 'factory',
    factoryView: 'build',
    showUI: true,
    selection: { nodeIds: [], edgeIds: [] },
    editing: null,
    toasts: [],
    dock: {
      build: { open: false, height: 240 },
      story: { open: false, height: 240 },
      simulate: { open: false, height: 240 },
      observe: { open: false, height: 240 },
      bottleneck: { open: false, height: 240 },
      movie: { open: false, height: 240 },
      phases: { open: false, height: 240 },
    },
  })
  useUI.setState({ lens: { build: 'none', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<FactorySections />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

describe('a drawing that only explains', () => {
  const only = () => host.querySelector<HTMLInputElement>(`[role="switch"][aria-label="${ONLY_EXPLAINS}"]`)!
  const row = () => host.querySelector<HTMLElement>('[data-build-row="explains"]')!

  it('is said by one switch, one undo step, with what it does below it while it is on', () => {
    const [before, was] = [steps(), serializeDocument(doc())]
    expect(row().textContent).toBe(ONLY_EXPLAINS)
    expect(only().checked).toBe(false)
    click(only())
    expect(doc().settings.explains).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(row().textContent).toContain(ONLY_EXPLAINS_MEANS)
    click(only())
    expect(serializeDocument(doc())).toBe(was)
    expect(row().textContent).toBe(ONLY_EXPLAINS)
    undo()
    expect(only().checked).toBe(true)
  })
})

describe('where the keyboard lands', () => {
  it('marks its root and its two first rows for Shift+Q and for the two commands', () => {
    expect(section()).toBe(host.firstElementChild)
    expect(section().querySelector('[data-build-row]')).toBe(officeRow())
    expect(officeRow().querySelector('input')).not.toBeNull()
    expect(kindsRow().querySelector('button')?.textContent).toBe('Add a kind')
  })
})

describe('office hours', () => {
  it('reads 9 to 17 without weekends, in grey, with nothing stored', () => {
    expect(hours().map((box) => box.value)).toEqual(['9', '17'])
    expect(officeRow().textContent).toContain('to')
    expect(officeRow().classList.contains('is-usual')).toBe(true)
    expect(weekends().checked).toBe(false)
    expect(doc().factory).toBeUndefined()
  })

  it('writes each hour as one undo step, in ink, and puts both back', () => {
    const before = steps()
    enter(hours()[0], '8')
    expect(office()).toEqual({ from: 8, to: 17, weekends: false })
    expect(steps()).toBe(before + 1)
    enter(hours()[1], '18')
    expect(office()).toEqual({ from: 8, to: 18, weekends: false })
    expect(steps()).toBe(before + 2)
    expect(officeRow().classList.contains('is-own')).toBe(true)
    const back = officeRow().querySelector<HTMLButtonElement>('.bf-row__back button')!
    expect(back.getAttribute('aria-label')).toBe('Use the usual: 9 to 17')
    click(back)
    expect(office()).toEqual({ from: 9, to: 17, weekends: false })
    undo()
    expect(office()).toEqual({ from: 8, to: 18, weekends: false })
  })

  it('holds the hours to a day, and the start before the end', () => {
    enter(hours()[0], '30')
    expect(office()).toEqual({ from: 23, to: 24, weekends: false })
    enter(hours()[1], '0')
    expect(office()).toEqual({ from: 0, to: 1, weekends: false })
    enter(hours()[0], '-4')
    expect(office()?.from).toBe(0)
    enter(hours()[1], 'abc')
    expect(office()).toEqual({ from: 0, to: 1, weekends: false })
    expect(officeWith({ from: 9, to: 17, weekends: true }, { from: 20 })).toEqual({ from: 20, to: 21, weekends: true })
    expect(officeWith({ from: 9, to: 17, weekends: false }, { to: 5 })).toEqual({ from: 4, to: 5, weekends: false })
    expect(officeWith({ from: 9, to: 17, weekends: false }, { from: 12 })).toEqual({ from: 12, to: 17, weekends: false })
  })

  it('"Weekends too" is a switch, one undo step', () => {
    const before = steps()
    click(weekends())
    expect(office()).toEqual({ from: 9, to: 17, weekends: true })
    expect(weekends().checked).toBe(true)
    expect(steps()).toBe(before + 1)
  })

  it('says how many shapes keep these hours', () => {
    // The Reviewer is a person, and people keep office hours.
    expect(host.textContent).toContain('1 shape keeps these hours.')
    act(() => useDoc.getState().updateNode('agent', { factory: { hours: 'office' } }))
    expect(host.textContent).toContain('2 shapes keep these hours.')
    act(() => useDoc.getState().removeNodes(['reviewer', 'agent']))
    expect(host.textContent).toContain('No shape keeps these hours.')
    expect(keepersWords(factoryGraph())).toBe('No shape keeps these hours.')
  })
})

describe('kinds of work', () => {
  it('counts the built-in kinds and the document\'s own', () => {
    expect(kindsRow().textContent).toContain(`${WORK_KINDS.length} built in, none of your own`)
    expect(kindsWords(0)).toBe('20 built in, none of your own')
    expect(kindsWords(2)).toBe('20 built in, 2 of your own')
  })

  it('adds "new kind" in the next free colour with its name open for typing, in one undo step', () => {
    const before = steps()
    click(button('Add a kind'))
    expect(kinds()).toHaveLength(1)
    expect(kinds()[0]).toMatchObject({ name: 'new kind', color: '#ff6b63', glyph: KIND_GLYPHS[0].id })
    expect(steps()).toBe(before + 1)
    const name = kindRows()[0].querySelector<HTMLInputElement>('input')!
    expect(document.activeElement).toBe(name)
    expect(name.value).toBe('new kind')
    expect([name.selectionStart, name.selectionEnd]).toEqual([0, 'new kind'.length])
    expect(kindsRow().textContent).toContain('20 built in, 1 of your own')
    click(button('Add a kind'))
    expect(kinds().map((kind) => kind.name)).toEqual(['new kind', 'new kind 2'])
    expect(kinds()[1].color).toBe('#ff9a3d')
    expect(new Set(kinds().map((kind) => kind.id)).size).toBe(2)
    undo()
    undo()
    expect(kinds()).toHaveLength(0)
  })

  it('renames, recolours and gives a glyph, each one undo step', () => {
    click(button('Add a kind'))
    const id = kinds()[0].id
    const before = steps()
    enter(kindRows()[0].querySelector<HTMLInputElement>('input')!, '  tax   form ')
    expect(kinds()[0]).toMatchObject({ id, name: 'tax form' })
    expect(steps()).toBe(before + 1)

    click(kindRows()[0].querySelector('.k-colorfield'))
    click(document.querySelector('.k-colorpop [aria-label="Yellow"]'))
    expect(kinds()[0]).toMatchObject({ id, name: 'tax form', color: '#ffd23f' })
    expect(steps()).toBe(before + 2)

    choose(kindRows()[0].querySelector('[role="combobox"]'), 'File')
    expect(kinds()[0]).toEqual({ id, name: 'tax form', color: '#ffd23f', glyph: 'file' })
    expect(steps()).toBe(before + 3)
    undo()
    expect(kinds()[0].glyph).toBe(KIND_GLYPHS[0].id)
  })

  it('keeps the old name when a name is rubbed out', () => {
    click(button('Add a kind'))
    const before = steps()
    enter(kindRows()[0].querySelector<HTMLInputElement>('input')!, '   ')
    expect(kinds()[0].name).toBe('new kind')
    expect(steps()).toBe(before)
    expect(kindRows()[0].querySelector<HTMLInputElement>('input')!.value).toBe('new kind')
  })

  it('removes a kind a connector carries, says how many go back, in one undo step', () => {
    click(button('Add a kind'))
    const id = kinds()[0].id
    enter(kindRows()[0].querySelector<HTMLInputElement>('input')!, 'tax form')
    act(() => useDoc.getState().updateEdge('toCi', { factory: { carries: id } }))
    act(() => useDoc.getState().updateNode('agent', { factory: { makes: id } }))
    expect(usesOfKind(doc(), id)).toEqual({ connectors: 1, takers: 0, shapes: 1 })
    const before = steps()
    click(kindRows()[0].querySelector('button[aria-label="Remove tax form"]'))
    expect(kinds()).toHaveLength(0)
    expect(doc().edges.toCi.factory).toBeUndefined()
    expect(doc().nodes.agent.factory).toBeUndefined()
    // A connector carries a kind and a shape makes one: "had" is true of both.
    expect(toasts()).toEqual(['Removed the kind "tax form". 1 connector that carried it and 1 shape that made it go back to what they had before.'])
    expect(removedWords('ledger', { connectors: 2, shapes: 0 })).toBe('Removed the kind "ledger". 2 connectors that carried it go back to what they carried before.')
    expect(removedWords('ledger', { connectors: 1, shapes: 0 })).toBe('Removed the kind "ledger". 1 connector that carried it goes back to what it carried before.')
    expect(removedWords('ledger', { connectors: 0, shapes: 1 })).toBe('Removed the kind "ledger". 1 shape that made it goes back to what it had before.')
    expect(steps()).toBe(before + 1)
    undo()
    expect(kinds()[0]).toMatchObject({ id, name: 'tax form' })
    expect(doc().edges.toCi.factory).toEqual({ carries: id })
  })

  it('removes a kind a hand-off takes only: the hand-off takes any kind of work again, in the same undo step, and the sentence counts it', () => {
    click(button('Add a kind'))
    const id = kinds()[0].id
    enter(kindRows()[0].querySelector<HTMLInputElement>('input')!, 'tax form')
    // What "Takes only" stores, and "Carries" beside it on the second connector.
    act(() => useDoc.getState().updateEdge('toCi', { factory: { only: id } }))
    act(() => useDoc.getState().updateEdge('toReviewer', { factory: { carries: id, only: id } }))
    expect(usesOfKind(doc(), id)).toEqual({ connectors: 1, takers: 2, shapes: 0 })
    const before = steps()
    click(kindRows()[0].querySelector('button[aria-label="Remove tax form"]'))
    expect(kinds()).toHaveLength(0)
    // Nothing goes on naming a kind that is gone (the specification's 3.3: "only" is a known kind, else '').
    expect(doc().edges.toCi.factory).toBeUndefined()
    expect(doc().edges.toReviewer.factory).toBeUndefined()
    expect(toasts()).toEqual(['Removed the kind "tax form". 1 connector that carried it and 2 hand-offs that took only it go back to what they had before.'])
    expect(steps()).toBe(before + 1)
    // A file of it names the kind nowhere.
    expect(serializeDocument(doc())).not.toContain(id)
    undo()
    expect(kinds()[0]).toMatchObject({ id, name: 'tax form' })
    expect(doc().edges.toCi.factory).toEqual({ only: id })
    expect(doc().edges.toReviewer.factory).toEqual({ carries: id, only: id })
    expect(steps()).toBe(before)
  })

  it('says what a hand-off that took only the kind goes back to, alone and beside the others', () => {
    expect(removedWords('ledger', { connectors: 0, takers: 1, shapes: 0 })).toBe('Removed the kind "ledger". 1 hand-off that took only it goes back to what it took before.')
    expect(removedWords('ledger', { connectors: 0, takers: 3, shapes: 0 })).toBe('Removed the kind "ledger". 3 hand-offs that took only it go back to what they took before.')
    expect(removedWords('ledger', { connectors: 2, takers: 1, shapes: 1 })).toBe(
      'Removed the kind "ledger". 2 connectors that carried it, 1 hand-off that took only it and 1 shape that made it go back to what they had before.',
    )
    expect(removedWords('ledger', { connectors: 0, takers: 0, shapes: 0 })).toBeNull()
  })

  it('takes the kind out of every diagram and of every what-if with it: a hand-off inside a shape, a change of a scenario', () => {
    click(button('Add a kind'))
    const id = kinds()[0].id
    enter(kindRows()[0].querySelector<HTMLInputElement>('input')!, 'tax form')
    let inner = ''
    act(() => {
      inner = useDoc.getState().createSubDiagram('ci')!
      useDoc.getState().apply((draft) => {
        const diagram = draft.diagrams![inner]
        const layerId = diagram.layers[0].id
        diagram.nodes.build = createNode({ id: 'build', layerId, concept: 'agent', label: 'Build', x: 0, z: 0 })
        diagram.nodes.test = createNode({ id: 'test', layerId, concept: 'agent', label: 'Test', x: 300, z: 0 })
        diagram.edges.inside = { ...createEdge({ id: 'inside', source: 'build', target: 'test' }), factory: { only: id } }
      })
    })
    const whatIf = createWhatIf({ name: 'Only tax forms', changes: [{ target: { edge: 'toCi' }, set: { only: id, share: 2 } }] })
    let scenario = ''
    act(() => {
      scenario = useDoc.getState().addScenario({
        name: 'A day',
        changes: [
          { target: { edge: 'toReviewer' }, set: { only: id, times: 2 } },
          { target: { edge: 'toCi' }, set: { only: id } },
        ],
        whatIfs: [whatIf],
      })
    })
    expect(usesOfKind(doc(), id)).toEqual({ connectors: 0, takers: 1, shapes: 0 })
    const before = steps()
    click(kindRows()[0].querySelector('button[aria-label="Remove tax form"]'))
    expect(doc().diagrams![inner].edges.inside.factory).toBeUndefined()
    const told = doc().factory!.scenarios.find((each) => each.id === scenario)!
    // A change keeps what else it set; one that set nothing else is taken out.
    expect(told.changes.map((change) => change.set)).toEqual([{ times: 2 }])
    expect(told.whatIfs![0].changes.map((change) => change.set)).toEqual([{ share: 2 }])
    expect(toasts()).toEqual(['Removed the kind "tax form". 1 hand-off that took only it goes back to what it took before.'])
    expect(steps()).toBe(before + 1)
    expect(serializeDocument(doc())).not.toContain(id)
  })

  it('leaves the keyboard in the row when a kind is removed: on the × of the next kind, then on "Add a kind"', () => {
    click(button('Add a kind'))
    enter(kindRows()[0].querySelector<HTMLInputElement>('input')!, 'tax form')
    click(button('Add a kind'))
    enter(kindRows()[1].querySelector<HTMLInputElement>('input')!, 'ledger')
    const remove = (name: string) => kindsRow().querySelector<HTMLButtonElement>(`button[aria-label="Remove ${name}"]`)!
    act(() => remove('tax form').focus())
    click(remove('tax form'))
    expect(kinds().map((kind) => kind.name)).toEqual(['ledger'])
    expect(document.activeElement).toBe(remove('ledger'))
    click(remove('ledger'))
    expect(kinds()).toEqual([])
    expect(document.activeElement).toBe(button('Add a kind'))
  })

  it('gives a typed name that another kind has a number, so that no two kinds read the same', () => {
    click(button('Add a kind'))
    enter(kindRows()[0].querySelector<HTMLInputElement>('input')!, 'tax form')
    click(button('Add a kind'))
    const before = steps()
    enter(kindRows()[1].querySelector<HTMLInputElement>('input')!, ' Tax  Form ')
    expect(kinds().map((kind) => kind.name)).toEqual(['tax form', 'Tax Form 2'])
    expect(kindRows()[1].querySelector<HTMLInputElement>('input')!.value).toBe('Tax Form 2')
    expect(steps()).toBe(before + 1)
    // The name of a built-in kind is taken too; a kind's own name is free for it.
    enter(kindRows()[1].querySelector<HTMLInputElement>('input')!, 'request')
    expect(kinds()[1].name).toBe('request 2')
    const there = steps()
    enter(kindRows()[1].querySelector<HTMLInputElement>('input')!, 'Request 2')
    expect(kinds()[1].name).toBe('Request 2')
    expect(steps()).toBe(there + 1)
    expect(freeKindName(kinds(), 'x'.repeat(LIMITS.name))).toHaveLength(LIMITS.name)
    const full = 'y'.repeat(LIMITS.name)
    expect(freeKindName([{ id: 'k', name: full, color: '#ffffff', glyph: 'tag' }], full)).toHaveLength(LIMITS.name)
    expect(freeKindName([{ id: 'k', name: full, color: '#ffffff', glyph: 'tag' }], full).endsWith(' 2')).toBe(true)
  })

  it('says nothing when the kind that is removed was not in use', () => {
    click(button('Add a kind'))
    click(kindRows()[0].querySelector('button[aria-label="Remove new kind"]'))
    expect(kinds()).toHaveLength(0)
    expect(toasts()).toEqual([])
    expect(removedWords('tax form', { connectors: 0, shapes: 0 })).toBeNull()
    expect(removedWords('tax form', { connectors: 3, shapes: 0 })).toBe(
      'Removed the kind "tax form". 3 connectors that carried it go back to what they carried before.',
    )
    expect(removedWords('tax form', { connectors: 1, shapes: 0 })).toBe(
      'Removed the kind "tax form". 1 connector that carried it goes back to what it carried before.',
    )
  })

  it('holds as many kinds as a file does, and no more', () => {
    const many: WorkKind[] = Array.from({ length: FACTORY_LIMITS.kinds }, (_, at) => ({ id: `kind_${at}`, name: `kind ${at}`, color: '#ff6b63', glyph: 'file' }))
    act(() =>
      useDoc.getState().apply((draft) => {
        draft.factory = { scenarios: [], kinds: many, office: { from: 9, to: 17, weekends: false }, kept: [] }
      }),
    )
    expect(kindRows()).toHaveLength(FACTORY_LIMITS.kinds)
    expect(button('Add a kind').disabled).toBe(true)
    expect(kindsRow().textContent).toContain('A diagram holds 60 kinds of its own at most.')
  })

  it('gives each new kind a colour no kind of the document has, and a name of its own', () => {
    const kind = (name: string, color: string): WorkKind => ({ id: name, name, color, glyph: 'file' })
    expect(nextKindColor([])).toBe('#ff6b63')
    expect(nextKindColor([kind('a', '#FF6B63'), kind('b', '#ff9a3d')])).toBe('#ffd23f')
    const all = PALETTE.map((swatch) => kind(swatch.id, swatch.color))
    expect(PALETTE.map((swatch) => swatch.color)).toContain(nextKindColor(all))
    expect(nextKindName([kind('task', '#fff')])).toBe('new kind')
    expect(nextKindName([kind('New kind', '#fff'), kind('new kind 2', '#fff')])).toBe('new kind 3')
  })

  it('offers 24 glyphs that this build draws, the file among them', () => {
    expect(KIND_GLYPHS).toHaveLength(24)
    expect(KIND_GLYPHS.map((glyph) => glyph.id)).toContain('file')
    expect(new Set(KIND_GLYPHS.map((glyph) => glyph.name)).size).toBe(24)
  })
})

describe('what takes part', () => {
  it('counts the shapes of the diagram on the stage by who does the work', () => {
    expect(takesPartWords(factoryGraph(), '')).toBe('4 shapes take part: 1 by an agent, 1 by code, 1 by a person, 1 system.')
    expect(host.textContent).toContain('4 shapes take part: 1 by an agent, 1 by code, 1 by a person, 1 system.')
  })

  it('a click sets the lens "Who does the work", the one every view has, and the tooltip says so', () => {
    expect(useUI.getState().lens.build).toBe('none')
    click(button('4 shapes take part'))
    expect(useUI.getState().lens.build).toBe('by')
    // The other views keep the lens they had: the lens is each view's own (ai-factory-spec.md, 2.7).
    expect(useUI.getState().lens).toEqual({ build: 'by', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' })
    expect(TAKES_PART_TIP).toBe(`${SHAPES_SHOW}: Who does the work`)
  })

  it('in another view the click sets that view\'s lens', () => {
    act(() => useUI.setState({ factoryView: 'simulate' }))
    click(button('4 shapes take part'))
    expect(useUI.getState().lens).toEqual({ build: 'none', story: 'none', simulate: 'by', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' })
  })

  it('says so when nothing takes part', () => {
    act(() => useDoc.getState().setDocument(createDocument('Empty')))
    expect(host.textContent).toContain('No shape takes part in a run yet.')
    expect(takesPartWords(factoryGraph(), '')).toBeNull()
  })
})

describe('check the factory', () => {
  it('says what there is to fix in the words of the strip', () => {
    expect(findingsWords({ toFix: 2, ideas: 4 })).toBe('2 to fix, 4 ideas')
    expect(findingsWords({ toFix: 0, ideas: 1 })).toBe('Nothing to fix, 1 idea')
    expect(findingsWords({ toFix: 3, ideas: 0 })).toBe('3 to fix')
    expect(findingsWords({ toFix: 0, ideas: 0 })).toBe('Nothing to fix')
    expect(host.querySelector('.bc-check')?.textContent).toMatch(/^Check the factory(Nothing to fix|\d+ to fix)/)
  })

  it('opens the list of what to fix itself until the command is registered', () => {
    expect(useUI.getState().dock.build.open).toBe(false)
    click(button('Check the factory'))
    expect(useUI.getState().dock.build.open).toBe(true)
  })

  it('runs the command once the view has registered it', () => {
    const run = vi.fn()
    registerCommands([{ id: 'build.findings', title: 'Show what to fix', group: 'Factory', run }])
    try {
      click(button('Check the factory'))
      expect(run).toHaveBeenCalledTimes(1)
      expect(useUI.getState().dock.build.open).toBe(false)
    } finally {
      unregisterCommands(['build.findings'])
    }
  })
})
