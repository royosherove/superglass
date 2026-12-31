// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../store/docStore'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { reachOf } from '../../ui/find/drawingItems'
import { itemsFound } from '../../ui/find/useItemsFound'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import type { PaletteItem } from './model'
import { withItems } from './onDrawing'
import { foundHow, known, takesAwayOnlyWhereAsked, whatCanRunFirst, whatRowIs } from './order'
import type { Found, Listed } from './order'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * A NAME OF SEVERAL WORDS THAT IS TYPED AS ONE, on the real registry: the blanks, hyphens, slashes and dots between its words may be left out
 * (../fuzzy.ts), and its row stands where a real match stands, in both interfaces and in both UIs.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface outlives a test: every other file of the folder reads the classic UI's list.
afterEach(() => chooseShell('full'))

const LISTS: readonly [Shell, ListState][] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]

const c = (shape: string): string => `insert.concept.${shape}`

function listOf(shell: Shell, state: ListState): ReturnType<typeof offered> {
  chooseShell(shell)
  enter(state)
  return offered()
}

/** Commands of these titles as what was typed finds them, each by a real match; true for one that can run. */
function foundOf(titles: Readonly<Record<string, boolean>>, typed: string): Found<Listed>[] {
  return Object.entries(titles).flatMap(([title, enabled]) => {
    const command: Command = { id: title, title, group: 'Edit', run: () => {} }
    const how = foundHow(known(command), typed)
    expect(how?.match.loose, `${title} by ${typed}`).toBe(false)
    return how ? [{ ...how, row: { command, enabled } }] : []
  })
}

/** The letters of a row's title that are marked. */
const marked = (row: PaletteItem): string => row.positions.map((at) => row.command.title[at]).join('')

describe('a name of several words, typed as one', () => {
  it.each(LISTS)('leads whole and begun, for anything and to add a shape (%s UI, %s)', (shell, state) => {
    const list = listOf(shell, state)
    const leads: Readonly<Record<string, string>> = { autoscaling: c('aws-auto-scaling'), killswitch: c('kill-switch'), agenttea: c('abstract-agent-team'), agentteam: c('abstract-agent-team') }
    for (const toAddAShape of [false, true]) {
      expect(Object.fromEntries(Object.keys(leads).map((typed) => [typed, listed(list, typed, [], toAddAShape)[0]?.command.id]))).toEqual(leads)
    }
    expect(listed(list, 'zoomtofit')[0].command.id).toBe('view.fit')
  })

  it('marks the letters that were typed, and lists no row of scattered letters beside it', () => {
    const rows = listed(listOf('full', 'B0'), 'autoscaling')
    expect(marked(rows[0])).toBe('AutoScaling')
    expect(rows.filter((row) => row.scattered)).toEqual([])
    // A shape that goes by the word stands under those that are called so.
    expect(rows.at(-1)).toMatchObject({ command: { id: c('abstract-slo-guarded-endpoint') }, also: 'autoscaling' })
  })

  it('takes the first row from no row that has the word, and stands under it', () => {
    for (const [shell, state] of LISTS) {
      const list = listOf(shell, state)
      const firstTwo = (typed: string) => listed(list, typed).slice(0, 2).map((row) => row.command.title)
      // A word that begins a word of a title or a search word: “dataflow” names a service, “builds” is a search word of the pipeline.
      expect(firstTwo('dataflow'), `${shell} ${state}`).toEqual(['Google Cloud Dataflow', 'Play data flow'])
      // A row that has the word and says it as one too keeps its place among those that have it.
      expect(listed(list, 'features')[0].command.title, `${shell} ${state}`).toBe('AWS SageMaker Feature Store')
      expect(listed(list, 'builds')[0].command.id, `${shell} ${state}`).toBe(c('ci-pipeline'))
      // An everyday word keeps the row from a title that is only begun, and gives it to one that was typed to a word's end.
      expect(firstTwo('coder'), `${shell} ${state}`).toEqual(['Developer', 'Code review'])
      expect(listed(list, 'backl')[0].command.id, `${shell} ${state}`).toBe(c('work-queue'))
      expect(firstTwo('killswitc'), `${shell} ${state}`).toEqual(['Feature flag service', 'Kill switch'])
      expect(firstTwo('killswitch'), `${shell} ${state}`).toEqual(['Kill switch', 'Feature flag service'])
    }
  })

  it('stands once in the classic UI in Basic, where an everyday word of the same shape puts it', () => {
    const rows = listed(listOf('full', 'BASIC'), 'oncal')
    const engineer = rows.filter((row) => row.command.title === 'On-call engineer')
    expect(engineer).toHaveLength(1)
    expect(rows[0]).toBe(engineer[0])
  })

  it('leads for each shape of the catalogue and each service whose name is two words, but where another name says the letters', () => {
    const list = listOf('full', 'B0')
    const ofTwo = list.filter((command) => {
      const { concept, resource } = whatRowIs(command.id)
      return concept !== undefined && !resource && /^[a-z]{2,} [a-z]{2,}$/i.test(command.title)
    })
    // One in five: the whole walk is long, and the rule reads letters alone.
    const some = ofTwo.filter((_, at) => at % 5 === 0)
    expect(some.length).toBeGreaterThan(50)
    expect(some.filter(({ title }) => listed(list, title.replace(' ', ''))[0]?.command.title !== title).map(({ title }) => title)).toEqual([])
  })

  it('leads over a shape on the drawing of the same name, which is found too and stands under it', () => {
    const list = listOf('full', 'BASIC')
    useDoc.getState().addNode({ layerId: useUI.getState().activeLayerId, x: 4000, z: 4000, label: 'Kill switch' })
    const { doc } = useDoc.getState()
    const page = (typed: string) => withItems(listed(list, typed), itemsFound(doc, reachOf(doc), typed), typed).filter((row) => row.type !== 'heading')
    for (const typed of ['kill switch', 'killswitch']) {
      const rows = page(typed)
      expect(rows[0], typed).toMatchObject({ command: { id: c('kill-switch') } })
      expect(rows.filter((row) => row.type === 'drawing' && 'found' in row), typed).toMatchObject([{ found: { item: { name: 'Kill switch' } } }])
    }
  })

  it('asks for a command that takes something away, which then hands its row to no other', () => {
    const list = listOf('full', 'MID')
    for (const typed of ['deletelay', 'deletelayer']) expect(listed(list, typed)[0], typed).toMatchObject({ enabled: true, command: { id: 'layer.delete' } })
    // The name of the thing alone hands the row on; the title typed as one does not.
    const ledBy = (typed: string) => takesAwayOnlyWhereAsked(foundOf({ 'Delete old bread': true, 'Show what delete old bread takes': true }, typed), typed)[0].row.command.title
    expect(['deleteo', 'deleteoldbread', 'oldbread'].map(ledBy)).toEqual(['Delete old bread', 'Delete old bread', 'Show what delete old bread takes'])
  })

  it('keeps the first row of a command that cannot run in the simple UI, greyed, as its title typed with its blanks does', () => {
    const list = listOf('lean', 'B0')
    for (const typed of ['copy style', 'copystyle']) expect(listed(list, typed)[0], typed).toMatchObject({ enabled: false, command: { id: 'style.copy' } })
    // Beside a command that can run and holds the same words.
    const ledBy = (typed: string) => whatCanRunFirst(foundOf({ 'Copy crust': false, 'Say what copy crust does': true }, typed), typed)[0].row.command.title
    expect(['copy crust', 'copycrust'].map(ledBy)).toEqual(['Copy crust', 'Copy crust'])
  })
})
