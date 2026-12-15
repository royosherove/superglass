import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { MenuActionItem, MenuItem } from '../../ui/kit'
import { checkBegins, checkEnds } from '../../ui/linked/asking'
import { useMetCopies } from '../../ui/linked/opened'
import type { MetCopy } from '../../ui/linked/opened'
import { pressIsFor } from '../../ui/linked/rowPress'
import { yesStands } from '../../ui/linked/standingYes'
import { COPY_ROWS } from '../../ui/linked/words'
import { buildContextMenu } from './contextMenu'
import { MORE } from './shapeMenuWords'

vi.mock('../../ui/linked/standingYes', () => ({ yesStands: vi.fn(() => false) }))

/**
 * The rows of a Diagram shape's own menu about the copy that the workspace keeps of the diagram it links to by a
 * web address. Each runs its command; the menu itself asks nobody anything.
 */

const ADDRESS = 'https://diagrams.example/team/payments.superglass.json'
const AT = { x: 400, y: 300 }
const IDS = ['diagram.open', 'diagram.checkLinked', 'diagram.itselfLinked', 'diagram.updateLinked', 'diagram.previousLinked', 'diagram.forgetLinked']
/** The row that forgets the copy: the last, there once the page has met a copy of the address. */
const FORGET = COPY_ROWS.forget('diagrams.example')
/** The row that switches whether the app checks by itself when the person goes inside. */
const ITSELF = 'Check diagrams.example when I go inside'
const MET: MetCopy = { name: 'Payments', fetched: 1_780_000_000_000, own: true, here: false, changed: false, previous: false }
const ABOUT_THE_COPY = /diagrams\.example/

const ran: string[] = []
const fake = (id: string): Command => ({ id, title: id, group: 'View', run: () => void ran.push(id), enabled: () => true })
const rows = (items: MenuItem[]): MenuActionItem[] => items.filter((item): item is MenuActionItem => item.type === undefined || item.type === 'item')

let id = ''
/** The rows of the shape's menu at its first level. */
const firstLevel = (): MenuActionItem[] => rows(buildContextMenu({ type: 'node', id }, AT))
/** The rows one level down under "More": every row about the diagram behind a shape but the one that opens it. */
const underMore = (): MenuActionItem[] => rows(firstLevel().find((row) => row.label === MORE)?.submenu ?? [])
const menu = (): MenuActionItem[] => [...firstLevel(), ...underMore()]
/** The rows that name the host, in their order. */
const aboutTheCopy = (): string[] => menu().map((row) => row.label).filter((label) => ABOUT_THE_COPY.test(label))

function link(linkedDiagram: string, concept = LINKED_DIAGRAM_CONCEPT): void {
  useDoc.getState().apply((draft) => {
    draft.nodes[id].concept = concept
    draft.nodes[id].linkedDiagram = linkedDiagram
  })
}

beforeEach(() => {
  ran.length = 0
  useDoc.getState().newDocument('Test')
  id = useDoc.getState().addNode({ layerId: useDoc.getState().doc.layers[0].id, label: 'Elsewhere' })
  useUI.setState({ appMode: 'basic', selection: { nodeIds: [id], edgeIds: [] }, editing: null, tool: 'select', placing: null })
  useMetCopies.setState({ met: {} })
  vi.mocked(yesStands).mockReturnValue(false)
  registerCommands(IDS.map(fake))
})

afterEach(() => unregisterCommands(IDS))

describe('the rows about the kept copy of a linked diagram', () => {
  it('offer "Check <host> for changes" to a Diagram shape whose link is a web address, one level down under "More", and the row that opens it at the first level', () => {
    link(ADDRESS)
    expect(firstLevel().map((row) => row.label)).toContain('Open the linked diagram')
    expect(underMore().map((row) => row.label).filter((label) => ABOUT_THE_COPY.test(label))).toEqual(['Check diagrams.example for changes', ITSELF])
    expect(aboutTheCopy()).toEqual(['Check diagrams.example for changes', ITSELF])
  })

  it('run the command of the list, which a person’s press alone runs', () => {
    link(ADDRESS)
    menu().find((row) => row.label === 'Check diagrams.example for changes')!.onSelect?.()
    expect(ran).toEqual(['diagram.checkLinked'])
  })

  it('say "Stop asking <host>" while a check of that address asks', () => {
    link(ADDRESS)
    checkBegins(ADDRESS)
    expect(aboutTheCopy()).toEqual(['Stop asking diagrams.example', ITSELF])
    checkEnds(ADDRESS)
    expect(aboutTheCopy()).toEqual(['Check diagrams.example for changes', ITSELF])
  })

  it('offer the changed diagram and the copy before the last update only where the page knows of them', () => {
    link(ADDRESS)
    useMetCopies.setState({ met: { [ADDRESS]: { ...MET, changed: true } } })
    expect(aboutTheCopy()).toEqual(['Check diagrams.example for changes', ITSELF, 'Update from diagrams.example', FORGET])
    useMetCopies.setState({ met: { [ADDRESS]: { ...MET, previous: true } } })
    expect(aboutTheCopy()).toEqual(['Check diagrams.example for changes', ITSELF, 'Use the other kept copy from diagrams.example', FORGET])
    menu().find((row) => row.label === 'Use the other kept copy from diagrams.example')!.onSelect?.()
    expect(ran).toEqual(['diagram.previousLinked'])
  })

  it('tick "Check <host> when I go inside" while the person’s yes stands for that address, and run its command with the address', () => {
    link(ADDRESS)
    const row = (): MenuActionItem => menu().find((one) => one.label === ITSELF)!
    expect(row().checked).toBe(false)
    vi.mocked(yesStands).mockImplementation((address) => address === ADDRESS)
    expect(row().checked).toBe(true)
    const allowed: boolean[] = []
    unregisterCommands(['diagram.itselfLinked'])
    registerCommands([{ ...fake('diagram.itselfLinked'), run: () => void allowed.push(pressIsFor(ADDRESS), pressIsFor('https://other.example/d.superglass.json')) }])
    row().onSelect?.()
    expect(allowed).toEqual([true, false])
  })

  it('hand the address they were worded for to their command, for that one press', () => {
    const other = 'https://other.example/d.superglass.json'
    link(ADDRESS)
    const allowed: boolean[] = []
    unregisterCommands(['diagram.checkLinked'])
    registerCommands([{ ...fake('diagram.checkLinked'), run: () => void allowed.push(pressIsFor(ADDRESS), pressIsFor(other)) }])
    menu().find((row) => row.label === 'Check diagrams.example for changes')!.onSelect?.()
    expect(allowed).toEqual([true, false])
    expect(pressIsFor(other)).toBe(true)
  })

  it('name the copy that the way back would bring where the page’s own step says which of the two stands in place', () => {
    link(ADDRESS)
    useMetCopies.setState({ met: { [ADDRESS]: { ...MET, previous: true, other: MET.fetched - 60_000 } } })
    expect(aboutTheCopy()).toEqual(['Check diagrams.example for changes', ITSELF, 'Use the previous copy from diagrams.example', FORGET])
    useMetCopies.setState({ met: { [ADDRESS]: { ...MET, previous: true, other: MET.fetched + 60_000 } } })
    expect(aboutTheCopy()).toEqual(['Check diagrams.example for changes', ITSELF, 'Use the updated copy from diagrams.example again', FORGET])
  })

  it('offer to forget the copy last, only where the page has met a copy of that address, and run the command with the address', () => {
    link(ADDRESS)
    expect(aboutTheCopy()).not.toContain(FORGET)
    useMetCopies.setState({ met: { 'https://other.example/d.superglass.json': MET } })
    expect(aboutTheCopy()).not.toContain(FORGET)
    useMetCopies.setState({ met: { [ADDRESS]: MET } })
    expect(aboutTheCopy()).toEqual(['Check diagrams.example for changes', ITSELF, FORGET])
    const allowed: boolean[] = []
    unregisterCommands(['diagram.forgetLinked'])
    registerCommands([{ ...fake('diagram.forgetLinked'), run: () => void allowed.push(pressIsFor(ADDRESS), pressIsFor('https://other.example/d.superglass.json')) }])
    menu().find((row) => row.label === FORGET)!.onSelect?.()
    expect(allowed).toEqual([true, false])
  })

  it.each<[string, () => void]>([
    ['a Diagram shape that links to a file of the workspace', () => link('payments.superglass.json')],
    ['a Diagram shape whose address is not taken', () => link('https://localhost/d.json')],
    ['any other shape, whatever link it carries', () => link(ADDRESS, 'service')],
    ['a Diagram shape with a diagram inside it, which opens that one', () => (link(ADDRESS), void useDoc.getState().createSubDiagram(id))],
  ])('offer nothing to %s', (_what, arrange) => {
    arrange()
    useMetCopies.setState({ met: { [ADDRESS]: { ...MET, changed: true, previous: true } } })
    expect(aboutTheCopy()).toEqual([])
  })
})
