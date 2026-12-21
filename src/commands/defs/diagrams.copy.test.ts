// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { checkBegins, checkEnds } from '../../ui/linked/asking'
import { checkByPress, takePrevious, takeUpdate } from '../../ui/linked/check'
import { copyAddress } from '../../ui/linked/copySpokenOf'
import { useForgetQuestion } from '../../ui/linked/forget'
import { idForCopy, useMetCopies } from '../../ui/linked/opened'
import type { MetCopy } from '../../ui/linked/opened'
import { pressedFor } from '../../ui/linked/rowPress'
import { setYes } from '../../ui/linked/standingYes'
import { COPY_COMMANDS } from '../../ui/linked/words'
import { commandHint, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, resetApp, select } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())
vi.mock('../../ui/linked/check', () => ({ checkByPress: vi.fn(async () => undefined), takeUpdate: vi.fn(async () => undefined), takePrevious: vi.fn(async () => undefined) }))
vi.mock('../../remote/workspaceFolder', () => ({ workspaceFolder: vi.fn(async () => '/home/me/diagrams'), workspaceFolderNow: vi.fn(() => '/home/me/diagrams') }))

/**
 * The four commands about the copy that the workspace keeps of a linked diagram: checking its address for
 * changes, taking the changed diagram, going back to the copy before it, and switching whether the app checks
 * by itself when the person goes inside. They speak of the address that the selected Diagram shape links to, or
 * of the kept copy that stands in front.
 */

const ASKED = { address: 'https://diagrams.example/team/payments.superglass.json', host: 'diagrams.example' }
const CHECK = 'diagram.checkLinked'
const UPDATE = 'diagram.updateLinked'
const PREVIOUS = 'diagram.previousLinked'
const ITSELF = 'diagram.itselfLinked'
const FORGET = 'diagram.forgetLinked'
const LIST = 'diagram.keptLinked'
const CHECKS_KEPT = 'superglass.linked.checks.v1'
const MET: MetCopy = { name: 'Payments', fetched: 1_780_000_000_000, own: true, here: false, changed: false, previous: false }

const enabled = (id: string): boolean => isEnabled(getCommand(id)!)
/** The command that the list of commands leads with for what is typed. */
const leads = (typed: string): string | undefined => paletteRows(allCommands(), typed).find((row): row is PaletteItem => row.type === 'command')?.command.id
const meet = (copy: Partial<MetCopy>): void => useMetCopies.setState({ met: { [ASKED.address]: { ...MET, ...copy } } })

/** Adds a Diagram shape with this link to the open diagram and selects it. */
function selectDiagramShape(linkedDiagram: string | undefined): void {
  const id = useDoc.getState().addNode({ layerId: doc().layers[0].id, x: 0, z: 0, label: 'Elsewhere' })
  useDoc.getState().apply((draft) => {
    draft.nodes[id].concept = LINKED_DIAGRAM_CONCEPT
    if (linkedDiagram !== undefined) draft.nodes[id].linkedDiagram = linkedDiagram
  })
  select([id])
}

beforeAll(() => registerAllCommands())

beforeEach(() => {
  resetApp()
  useMetCopies.setState({ met: {} })
  useForgetQuestion.setState({ asked: null })
  localStorage.removeItem(CHECKS_KEPT)
  for (const door of [checkByPress, takeUpdate, takePrevious]) vi.mocked(door).mockClear()
})

describe('the commands about the kept copy of a linked diagram', () => {
  it('are titled as the app’s sentences name them', () => {
    expect([CHECK, UPDATE, PREVIOUS, ITSELF, FORGET, LIST].map((id) => getCommand(id)!.title)).toEqual([
      COPY_COMMANDS.check,
      COPY_COMMANDS.update,
      COPY_COMMANDS.previous,
      COPY_COMMANDS.itself,
      COPY_COMMANDS.forget,
      COPY_COMMANDS.list,
    ])
  })

  it('speak of the one address that a message which offers one of them is said of: none here, then the selected Diagram shape’s', () => {
    expect([copyAddress(), enabled(CHECK)]).toEqual([undefined, false])
    selectDiagramShape(` ${ASKED.address}#top`)
    expect([copyAddress(), enabled(CHECK)]).toEqual([ASKED, true])
  })

  it('has the list of the kept copies as a command that can always run: it leads its own title, and “linked” leads with the check still', () => {
    expect([enabled(LIST), commandUnavailable(LIST)]).toEqual([true, undefined])
    expect([leads(COPY_COMMANDS.list), leads('kept copies'), leads('linked')]).toEqual([LIST, LIST, CHECK])
    selectDiagramShape(ASKED.address)
    expect([enabled(LIST), leads('linked'), leads('linked diagram')]).toEqual([true, CHECK, CHECK])
  })

  it('asks before it forgets: the command opens the question about the address of the selected Diagram shape, and sends nothing', () => {
    const sent = vi.fn()
    vi.stubGlobal('fetch', sent)
    selectDiagramShape(` ${ASKED.address}#top`)
    expect([enabled(FORGET), commandHint(FORGET)]).toEqual([true, 'Asks first, then removes the kept copy'])
    runCommand(FORGET)
    expect(useForgetQuestion.getState().asked).toEqual(ASKED)
    expect(sent).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('opens no question while a label is typed, and none at the press of a row that was worded for another address', () => {
    selectDiagramShape(ASKED.address)
    useUI.setState({ editing: { type: 'node', id: 'any' } })
    runCommand(FORGET)
    useUI.setState({ editing: null })
    pressedFor('https://other.example/d.superglass.json', () => runCommand(FORGET))
    expect(useForgetQuestion.getState().asked).toBeNull()
    pressedFor(ASKED.address, () => runCommand(FORGET))
    expect(useForgetQuestion.getState().asked).toEqual(ASKED)
  })

  it('is greyed with no Diagram shape with a web address selected and no kept copy in front, and says what to select', () => {
    expect([enabled(FORGET), commandUnavailable(FORGET)]).toEqual([false, 'Select a Diagram shape with a web address first'])
    selectDiagramShape('payments.superglass.json')
    expect(enabled(FORGET)).toBe(false)
  })

  it('checks for the selected Diagram shape whose link is a web address, with that address, and says whom it asks', () => {
    selectDiagramShape(` ${ASKED.address}#top`)
    expect(enabled(CHECK)).toBe(true)
    expect(commandHint(CHECK)).toBe('Asks diagrams.example whether the diagram has changed')
    runCommand(CHECK)
    expect(vi.mocked(checkByPress).mock.calls).toEqual([[ASKED]])
  })

  it('says that the same command stops a check that is asking', () => {
    selectDiagramShape(ASKED.address)
    checkBegins(ASKED.address)
    expect(commandHint(CHECK)).toBe('Stops asking diagrams.example')
    checkEnds(ASKED.address)
  })

  it.each<[string, string | undefined]>([
    ['a Diagram shape that links to a file of the workspace', 'payments.superglass.json'],
    ['a Diagram shape with no link', undefined],
    ['a Diagram shape whose address is not taken', 'https://localhost/d.json'],
  ])('does nothing for %s, and says what it waits for', (_what, link) => {
    selectDiagramShape(link)
    for (const id of [CHECK, UPDATE, PREVIOUS, ITSELF]) {
      expect(enabled(id)).toBe(false)
      expect(commandUnavailable(id)).toBe('Select a Diagram shape with a web address first')
      runCommand(id)
    }
    for (const door of [checkByPress, takeUpdate, takePrevious]) expect(door).not.toHaveBeenCalled()
    expect(localStorage.getItem(CHECKS_KEPT)).toBeNull()
  })

  it('does nothing with no shape selected and no kept copy in front', () => {
    for (const id of [CHECK, UPDATE, PREVIOUS, ITSELF]) expect(enabled(id)).toBe(false)
  })

  it('switches whether the app checks by itself for the selected Diagram shape, is ticked while it does, and says the state and the host after its title', async () => {
    selectDiagramShape(ASKED.address)
    const ticked = (): boolean | undefined => getCommand(ITSELF)!.checked?.()
    expect([enabled(ITSELF), ticked(), commandHint(ITSELF)]).toEqual([true, false, 'Off for this address: going inside asks diagrams.example nothing'])
    runCommand(ITSELF)
    await vi.waitFor(() => expect(ticked()).toBe(true))
    expect(commandHint(ITSELF)).toBe('On for this address: going inside asks diagrams.example, once a day at the most, and keeps a changed diagram beside your copy')
    runCommand(ITSELF)
    await vi.waitFor(() => expect(ticked()).toBe(false))
    for (const door of [checkByPress, takeUpdate, takePrevious]) expect(door).not.toHaveBeenCalled()
  })

  it('is ticked by what the browser keeps for that address alone, and says what it switches where nothing is selected', async () => {
    await setYes('https://other.example/d.superglass.json', true, 1)
    selectDiagramShape(ASKED.address)
    expect(getCommand(ITSELF)!.checked?.()).toBe(false)
    select([])
    expect(commandHint(ITSELF)).toBe('Whether going inside asks the host for changes')
  })

  it('switches nothing at the press of a menu row that was worded for another address', async () => {
    selectDiagramShape(ASKED.address)
    pressedFor('https://other.example/d.superglass.json', () => runCommand(ITSELF))
    await Promise.resolve()
    expect(localStorage.getItem(CHECKS_KEPT)).toBeNull()
  })

  it('takes the changed diagram only where the page knows that one waits, and says what to do first where it knows of none', () => {
    selectDiagramShape(ASKED.address)
    expect(enabled(UPDATE)).toBe(false)
    expect(commandUnavailable(UPDATE)).toBe(`No update is known of it: choose “${COPY_COMMANDS.check}” first`)
    meet({ changed: true })
    expect(enabled(UPDATE)).toBe(true)
    runCommand(UPDATE)
    expect(vi.mocked(takeUpdate).mock.calls).toEqual([[ASKED]])
    expect(takePrevious).not.toHaveBeenCalled()
  })

  it('goes back to the copy before the last update only where the page knows that one is kept', () => {
    selectDiagramShape(ASKED.address)
    meet({})
    expect(enabled(PREVIOUS)).toBe(false)
    expect(commandUnavailable(PREVIOUS)).toBe('No copy from before an update is known of it')
    meet({ previous: true })
    expect(enabled(PREVIOUS)).toBe(true)
    runCommand(PREVIOUS)
    expect(vi.mocked(takePrevious).mock.calls).toEqual([[ASKED]])
  })

  it.each(['factory', 'basic'] as const)('leads the list with the check where "linked" is typed and an update is known, in %s: Enter takes no update that the typing did not ask for', (appMode) => {
    useUI.setState({ appMode })
    selectDiagramShape(ASKED.address)
    meet({ changed: true, previous: true })
    for (const typed of ['linked', 'linked diagram', 'the linked', 'is linked', 'Linked']) expect(leads(typed), typed).toBe(CHECK)
    for (const typed of ['update the linked', 'update diagram']) expect(leads(typed), typed).toBe(UPDATE)
  })

  it.each(['factory', 'basic'] as const)('never has the command that forgets lead a typing that did not ask for it, in the %s interface: Enter opens its question only where its own words are typed with “linked”', (appMode) => {
    useUI.setState({ appMode })
    selectDiagramShape(ASKED.address)
    meet({ changed: true, previous: true })
    // “forget” alone leads with what it led with before the command came: the family stands behind until “linked” is typed whole.
    for (const typed of ['linked', 'linked diagram', 'copy', 'the copy', 'previous copy', 'diagram', 'forget']) expect(leads(typed), typed).not.toBe(FORGET)
    for (const typed of ['forget linked', 'forget the linked diagram', COPY_COMMANDS.forget]) expect(leads(typed), typed).toBe(FORGET)
  })

  it('sends nothing at the press of a menu row that was worded for another address than the one the command speaks of now', () => {
    selectDiagramShape(ASKED.address)
    pressedFor('https://other.example/d.superglass.json', () => runCommand(CHECK))
    expect(vi.mocked(checkByPress)).not.toHaveBeenCalled()
    pressedFor(ASKED.address, () => runCommand(CHECK))
    expect(vi.mocked(checkByPress).mock.calls).toEqual([[ASKED]])
  })

  it('says after the title of the way back which copy it would bring: the one from before the last update, the updated one after a step back, or either where the page cannot tell', () => {
    selectDiagramShape(ASKED.address)
    meet({ previous: true, other: MET.fetched - 60_000 })
    expect(commandHint(PREVIOUS)).toBe('The copy from before the last update')
    meet({ previous: true, other: MET.fetched + 60_000 })
    expect(commandHint(PREVIOUS)).toBe('The updated copy, which you stepped back from')
    meet({ previous: true })
    expect(commandHint(PREVIOUS)).toBe('The other of the two kept copies: the one from before the last update, or the updated one after a step back')
  })

  it('speaks of the kept copy that stands in front where no Diagram shape is selected', () => {
    const id = idForCopy(ASKED, { name: 'Payments', fetched: MET.fetched, fetchedHere: true, changed: false, previous: true })
    useDoc.getState().setDocument({ ...doc(), id })
    meet({ previous: true })
    expect([enabled(CHECK), enabled(UPDATE), enabled(PREVIOUS)]).toEqual([true, false, true])
    runCommand(CHECK)
    runCommand(PREVIOUS)
    expect(vi.mocked(checkByPress).mock.calls).toEqual([[ASKED]])
    expect(vi.mocked(takePrevious).mock.calls).toEqual([[ASKED]])
  })
})
