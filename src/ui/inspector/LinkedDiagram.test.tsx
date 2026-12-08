// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { LINK_ADDRESS_SAYS } from '../../model/linkAddress'
import { LINKED_DIAGRAM_CONCEPT, NO_LINK_YET, placeOfLink } from '../../model/linkedDiagram'
import type { NodeItem } from '../../model/types'
import { TECH } from '../../name.mjs'
import { useDoc } from '../../store/docStore'
import { choose, enter, entries, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { useMetCopies } from '../linked/opened'
import { readWorkspaceNames, useWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { LinkedDiagram } from './LinkedDiagram'
import { PART } from './partNames'
import { partsShown } from './shapeParts'

const NAMES = new Map([
  ['payments', 'Payments'],
  ['billing', 'Billing'],
])

vi.mock('../linkedDiagram/workspaceNames', async (original) => {
  const real = await original<typeof import('../linkedDiagram/workspaceNames')>()
  return { ...real, readWorkspaceNames: vi.fn() }
})

const sheet = (): NodeItem => useDoc.getState().doc.nodes.sheet
let root: HTMLElement
const select = (): Element => root.querySelector('[role="combobox"]')!
const field = (): HTMLInputElement => root.querySelector<HTMLInputElement>('[data-link-file]')!
const says = (): string => root.querySelector('[data-link-says]')?.textContent ?? ''

beforeEach(async () => {
  prepare()
  const doc = createDocument()
  doc.nodes.sheet = createNode({ layerId: doc.layers[0].id, id: 'sheet', concept: LINKED_DIAGRAM_CONCEPT })
  doc.nodes.plain = createNode({ layerId: doc.layers[0].id, id: 'plain' })
  useDoc.getState().setDocument(doc)
  useWorkspaceNames.setState({ names: undefined })
  useMetCopies.setState({ met: {} })
  vi.mocked(readWorkspaceNames).mockReset().mockImplementation(async () => {
    useWorkspaceNames.setState({ names: NAMES })
    return NAMES
  })
  root = mount(<Shown />)
  await vi.waitFor(() => expect(select()).not.toBeNull())
})
afterEach(unmountAll)

/** The section for the shape as the document has it now. */
function Shown() {
  const node = useDoc((s) => s.doc.nodes.sheet)
  return <LinkedDiagram node={node} />
}

describe('the section "Linked diagram"', () => {
  it('is there for one Diagram shape in place of "Diagram inside", and for no other shape', () => {
    const { doc } = useDoc.getState()
    const parts = (node: NodeItem) => partsShown({ nodes: [node], ids: [node.id], factory: false, together: false }, doc)
    expect([parts(doc.nodes.sheet).includes(PART.linked), parts(doc.nodes.sheet).includes(PART.inside)]).toEqual([true, false])
    expect([parts(doc.nodes.plain).includes(PART.linked), parts(doc.nodes.plain).includes(PART.inside)]).toEqual([false, true])
  })

  it('says "No diagram yet" of a shape with no link, and shows how a link is written', () => {
    expect(says()).toBe(NO_LINK_YET)
    expect(field().placeholder).toBe('payments.superglass.json')
  })

  it('offers the diagrams of the workspace by their names', () => {
    expect(entries(select())).toEqual(['Billing', 'Payments'])
  })

  it('links the shape to the diagram that is chosen, in one undo step, and names it', () => {
    const before = undoSteps()
    choose(select(), 'Payments')
    expect(sheet().linkedDiagram).toBe('payments.superglass.json')
    expect(undoSteps()).toBe(before + 1)
    expect([says(), field().value]).toEqual(['Payments', 'payments.superglass.json'])
  })

  it('shows as chosen the diagram that a link names under either ending', () => {
    const chosen = (): string | null | undefined => root.querySelector('.k-select__value')?.textContent
    expect(chosen()).toBe('Choose a diagram')
    // The last is a link as a hand or a program may write it into a file: the same diagram, in other letters than the offer's.
    for (const link of [...TECH.drawing.read.map((end) => `billing${end}`), `./billing${TECH.drawing.written}`]) {
      act(() => useDoc.getState().apply((draft) => void (draft.nodes.sheet.linkedDiagram = link)))
      expect([link, chosen()]).toEqual([link, 'Billing'])
    }
    act(() => useDoc.getState().apply((draft) => void (draft.nodes.sheet.linkedDiagram = `gone${TECH.drawing.written}`)))
    expect(chosen()).toBe('Choose a diagram')
  })

  it('takes a typed path, and says "Not found" of one the workspace has no diagram for', () => {
    enter(field(), 'gone.superglass.json')
    expect(sheet().linkedDiagram).toBe('gone.superglass.json')
    expect(says()).toBe('Not found: gone.superglass.json')
  })

  it('refuses a typed path that leaves the workspace in one sentence, keeps none of it and asks nothing of it', () => {
    const asked = vi.mocked(readWorkspaceNames).mock.calls.length
    const refused = placeOfLink('../secret.superglass.json')
    enter(field(), '../secret.superglass.json')
    expect(says()).toBe(refused.kind === 'refused' && refused.why)
    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect('linkedDiagram' in sheet()).toBe(false)
    expect(vi.mocked(readWorkspaceNames).mock.calls.length).toBe(asked)
  })

  it('takes a typed web address, keeps it as it is spelled in one undo step, and says its host', () => {
    const before = undoSteps()
    enter(field(), ' https://Diagrams.Example/team/payments.superglass.json#top ')
    expect(sheet().linkedDiagram).toBe('https://diagrams.example/team/payments.superglass.json')
    expect(undoSteps()).toBe(before + 1)
    expect([says(), field().value]).toEqual(['diagrams.example', 'https://diagrams.example/team/payments.superglass.json'])
    expect(field().getAttribute('aria-invalid')).not.toBe('true')
  })

  it.each([
    ['https://localhost/d.json', LINK_ADDRESS_SAYS['local-name']],
    ['https://example.com:8443/d.json', LINK_ADDRESS_SAYS.port],
    ['https://user:secret@example.com/d.json', LINK_ADDRESS_SAYS.credentials],
    ['https://127.0.0.1/d.json', LINK_ADDRESS_SAYS.number],
  ])('refuses the web address %s in the sentence of its rule, keeps none of it and asks nothing of it', (typed, sentence) => {
    const fetched = vi.fn()
    vi.stubGlobal('fetch', fetched)
    enter(field(), typed)
    vi.unstubAllGlobals()
    expect(says()).toBe(sentence)
    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect('linkedDiagram' in sheet()).toBe(false)
    expect(fetched).not.toHaveBeenCalled()
  })

  it('says of the copy the workspace keeps what the page met at a person’s own presses on the shape, and asks nobody', () => {
    const fetched = vi.fn()
    vi.stubGlobal('fetch', fetched)
    const copy = (): string | undefined => root.querySelector('[data-link-copy]')?.textContent
    enter(field(), 'https://diagrams.example/team/payments.superglass.json')
    expect(copy()).toBeUndefined()
    const met = { name: 'Payments', fetched: new Date(2025, 0, 2, 9, 0).getTime(), own: true, here: false, changed: false, previous: false }
    act(() => useMetCopies.setState({ met: { 'https://diagrams.example/team/payments.superglass.json': met, 'https://diagrams.example/team/other.superglass.json': { ...met, name: 'Other' } } }))
    expect(copy()).toBe('A copy is kept in this workspace, your download of 2 Jan 2025: “Payments”.')
    enter(field(), 'payments.superglass.json')
    expect(copy()).toBeUndefined()
    vi.unstubAllGlobals()
    expect(fetched).not.toHaveBeenCalled()
  })

  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])('says of no copy where the link is the path "%s", a name that every object answers to', (path) => {
    enter(field(), path)
    expect(root.querySelector('[data-link-copy]')).toBeNull()
  })

  it('says over the field that a link is a file of the workspace or a web address', () => {
    expect(root.textContent).toContain('Its file in the workspace, or a web address')
  })

  it('takes the link away when the field is emptied', () => {
    choose(select(), 'Payments')
    enter(field(), '')
    expect('linkedDiagram' in sheet()).toBe(false)
    expect(says()).toBe(NO_LINK_YET)
  })
})
