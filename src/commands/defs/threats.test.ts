// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { contentOf } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { threatsAndFixes, threatsInLayers } from '../../samples/bikeShare/threats'
import { threatsByTrust } from '../../samples/bikeShare/threatsByTrust'
import { useDoc } from '../../store/docStore'
import { NOT_READ } from '../../threats/bound'
import { checkOf, drawingsOf } from '../../threats/check'
import { readingOf } from '../../threats/crossings'
import type { Flow } from '../../threats/crossings'
import { knot } from '../../threats/largeDrawings'
import { moveSaid } from '../../threats/moves'
import { seededInLayers } from '../../threats/seededTesting'
import { made, notesOverLevels, withStrayLayer } from '../../threats/testing'
import type { Made } from '../../threats/testing'
import { commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, getCommand, isEnabled, runCommand, shortcutLabel } from '../registry'
import { registerAllCommands } from './index'
import { endsBy } from './standsOutSaid'
import { doc, resetApp, select, toasts, ui } from './testkit'
import { crossingsOf } from './threats'
import { ADD_A_BOUNDARY_FIRST, CROSSINGS, crossingsSay, TITLE } from './threatsWords'
import type { Crossings } from './threatsWords'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

/**
 * Three trust boundaries in a row, as the example on storeys has them: outside, a cloud, a data tier. Six
 * flows: one inside the cloud, two down a level, one up a level, one from outside straight to the data, and
 * one between two shapes outside. On storeys each boundary stands on a layer of its own, the least trusted
 * on top; flat they stand on one layer.
 */
function levels(flat = false): Made {
  const d = made(['data', 'cloud', 'outside'])
  const on = (layer: string): string => (flat ? 'data' : layer)
  d.zone('Outside', on('outside'), [-1000, 0, 600, 600])
  d.zone('Cloud', on('cloud'), [0, 0, 600, 600])
  d.zone('Data tier', on('data'), [1000, 0, 600, 600])
  d.shape('Rider', on('outside'), -1100, 0)
  d.shape('Dock', on('outside'), -900, 0)
  d.shape('Gateway', on('cloud'), -100, 0)
  d.shape('Rentals', on('cloud'), 100, 0)
  d.shape('Rentals database', on('data'), 1000, 0)
  d.flow('Rider', 'Dock')
  d.flow('Rider', 'Gateway')
  d.flow('Gateway', 'Rentals')
  d.flow('Rentals', 'Rentals database')
  d.flow('Rentals', 'Rider')
  d.flow('Dock', 'Rentals database')
  return d
}

const CROSSING = ['Rider>Gateway', 'Rentals>Rentals database', 'Rentals>Rider', 'Dock>Rentals database']
const ENDS = ['Rider', 'Gateway', 'Rentals', 'Rentals database', 'Dock']

/** The counts of a diagram of 14 flows: as many cross as the moves count, unless it is said. */
const counts = (over: Partial<Crossings>): Crossings => ({ all: 14, crossing: over.moves ? over.moves.falls + over.moves.climbs + over.moves.stays : 0, skips: [], ...over })

beforeAll(() => registerAllCommands())

describe('the flows that cross a boundary', () => {
  it('are the flows that the reading says cross one, with the shapes at their ends, in the order of the file', () => {
    expect(crossingsOf(levels().doc)).toEqual({
      edgeIds: CROSSING,
      nodeIds: ENDS,
      counts: { all: 6, crossing: 4, moves: { falls: 3, climbs: 1, stays: 0 }, skips: [['Dock', 'Rentals database']] },
    })
  })

  it('are the same flows flat, where the drawing shows no levels and no move is counted', () => {
    expect(crossingsOf(levels(true).doc)).toEqual({ edgeIds: CROSSING, nodeIds: ENDS, counts: { all: 6, crossing: 4, skips: [] } })
  })

  it('are five of the nine flows of the example on storeys: four fall, one climbs, and the dock’s flow skips the cloud', () => {
    const drawing = contentOf(threatsByTrust())
    const { edgeIds, nodeIds, counts: counted } = crossingsOf(drawing)
    const crossing = readingOf(drawing).flows.filter((flow) => flow.crosses.length > 0)
    expect(edgeIds).toEqual(crossing.map((flow) => flow.connector))
    expect(new Set(nodeIds)).toEqual(new Set(edgeIds.flatMap((id) => [drawing.edges[id].source.nodeId, drawing.edges[id].target.nodeId])))
    expect(counted).toEqual({ all: 9, crossing: 5, moves: { falls: 4, climbs: 1, stays: 0 }, skips: [['Dock', 'Rentals database']] })
    expect(crossingsSay(counted)).toBe('5 of 9 flows cross a boundary. 4 fall into more trust, 1 climbs out. 1 skips a level: “Dock” to “Rentals database”.')
  })

  it('reads a fall as a way into more trust and a climb as a way out of it, as the sentence says them', () => {
    const { flows } = readingOf(levels().doc)
    expect(flows.filter((flow) => flow.crosses.length > 0).map((flow) => [flow.move, flow.trust])).toEqual([
      ['falls', 'more'],
      ['falls', 'more'],
      ['climbs', 'less'],
      ['falls', 'more'],
    ])
  })

  it('has nothing where no flow crosses a boundary, and only reads the drawing', () => {
    const d = made()
    d.zone('Cloud', 'ground', [0, 0, 600, 600])
    d.shape('Gateway', 'ground', -100, 0)
    d.shape('Rentals', 'ground', 100, 0)
    d.flow('Gateway', 'Rentals')
    const before = structuredClone(d.doc)
    expect(crossingsOf(d.doc)).toEqual({ edgeIds: [], nodeIds: [], counts: { all: 1, crossing: 0, skips: [] } })
    expect(d.doc).toEqual(before)
  })
})

/** What one side says of a diagram: how many flows cross a boundary, how many of them it says fall, climb and stay where it says moves at all, and how many skip a level. */
interface Said {
  crossing: number
  moves?: Record<Flow['move'], number>
  skips: number
}

/** The main diagram of a drawing as the command counts it and as the list says it. */
function bothSay(doc: ArchDocument): { command: Said; list: Said } {
  const [drawing] = drawingsOf(doc)
  const { counts } = crossingsOf(drawing.content)
  const { read, crossings, rows } = checkOf([drawing])
  const ending = (move: Flow['move']): number => crossings.filter(({ sentence }) => sentence.endsWith(` It ${moveSaid(move)}.`)).length
  const [falls, climbs] = [ending('falls'), ending('climbs')]
  return {
    command: { crossing: counts.crossing, ...(counts.moves ? { moves: counts.moves } : {}), skips: counts.skips.length },
    list: {
      crossing: read.crossing,
      ...(read.levels ? { moves: { falls, climbs, stays: read.crossing - falls - climbs } } : {}),
      skips: rows.filter((row) => row.code === 'level-skipped').reduce((all, row) => all + row.flows.length, 0),
    },
  }
}

describe('what the command counts and what the list of the threat model says', () => {
  it('are the same of each of the three examples of a threat model', () => {
    for (const example of [threatsAndFixes, threatsInLayers, threatsByTrust]) {
      const { command, list } = bothSay(example())
      expect(command, example.name).toEqual(list)
    }
  })

  it('say no move on the example whose upper layer holds what was found, and the moves on the example on storeys', () => {
    expect(crossingsSay(crossingsOf(contentOf(threatsInLayers())).counts)).toBe('10 of 13 flows cross a boundary.')
    expect(bothSay(threatsInLayers()).list).toEqual({ crossing: 10, skips: 0 })
    expect(bothSay(threatsByTrust()).list).toEqual({ crossing: 5, moves: { falls: 4, climbs: 1, stays: 0 }, skips: 1 })
  })

  it('say no flow that skips a level from a layer without a trust boundary: a note over two levels with a flow past the upper one', () => {
    const { doc } = notesOverLevels()
    expect(bothSay(doc)).toEqual({ command: { crossing: 2, skips: 0 }, list: { crossing: 2, skips: 0 } })
    expect(crossingsSay(crossingsOf(contentOf(doc)).counts)).toBe('All 2 flows cross a boundary.')
  })

  it('say the flow that skips a level of the example on storeys with one shape alone on a new layer without a trust boundary, where neither counts a move', () => {
    const doc = withStrayLayer(threatsByTrust(), 3)
    expect(bothSay(doc)).toEqual({ command: { crossing: 5, skips: 1 }, list: { crossing: 5, skips: 1 } })
    expect(crossingsSay(crossingsOf(contentOf(doc)).counts)).toBe('5 of 9 flows cross a boundary. 1 skips a level: “Dock” to “Rentals database”.')
  })

  it('are the same of 500 drawings in layers made by chance, with levels of trust and without', () => {
    const differ: number[] = []
    let [withLevels, betweenLayersAlone, skipping, skippingWithoutLevels] = [0, 0, 0, 0]
    for (let seed = 1; seed <= 500; seed++) {
      const doc = seededInLayers(seed)
      const { command, list } = bothSay(doc)
      if (JSON.stringify(command) !== JSON.stringify(list)) differ.push(seed)
      if (list.skips > 0) skipping++
      if (list.skips > 0 && !list.moves) skippingWithoutLevels++
      if (list.moves) withLevels++
      else if (readingOf(doc).flows.some((flow) => flow.crosses.length > 0 && flow.move !== 'stays')) betweenLayersAlone++
    }
    expect(differ).toEqual([])
    // All kinds are among them: drawings that show levels, drawings whose crossing flows change layer and show none, and flows that skip a level, with levels shown and without.
    expect(withLevels).toBeGreaterThan(50)
    expect(betweenLayersAlone).toBeGreaterThan(50)
    expect(skipping).toBeGreaterThan(50)
    expect(skippingWithoutLevels).toBeGreaterThan(5)
  })
})

describe('the sentence that counts them', () => {
  it('says how many of the flows cross, how many fall and climb, and which skips a level', () => {
    expect(crossingsSay(counts({ moves: { falls: 7, climbs: 2, stays: 0 }, skips: [['Dock', 'Rentals database']] }))).toBe(
      '9 of 14 flows cross a boundary. 7 fall into more trust, 2 climb out. 1 skips a level: “Dock” to “Rentals database”.',
    )
  })

  it('has a form for none, for one and for all', () => {
    expect(crossingsSay(counts({}))).toBe('No flow crosses a boundary.')
    expect(crossingsSay(counts({ all: 0 }))).toBe('No flow crosses a boundary.')
    expect(crossingsSay(counts({ moves: { falls: 1, climbs: 0, stays: 0 } }))).toBe('1 of 14 flows crosses a boundary. It falls into more trust.')
    expect(crossingsSay(counts({ moves: { falls: 0, climbs: 1, stays: 0 } }))).toBe('1 of 14 flows crosses a boundary. It climbs out.')
    expect(crossingsSay(counts({ all: 1, moves: { falls: 1, climbs: 0, stays: 0 }, skips: [['Dock', 'Vault']] }))).toBe(
      'The only flow crosses a boundary. It falls into more trust. It skips a level: “Dock” to “Vault”.',
    )
    expect(crossingsSay(counts({ all: 3, moves: { falls: 3, climbs: 0, stays: 0 } }))).toBe('All 3 flows cross a boundary. All fall into more trust.')
    expect(crossingsSay(counts({ moves: { falls: 0, climbs: 2, stays: 0 } }))).toBe('2 of 14 flows cross a boundary. All climb out.')
  })

  it('says a flow that stays on its level only beside one that changes level', () => {
    expect(crossingsSay(counts({ moves: { falls: 6, climbs: 2, stays: 1 } }))).toBe('9 of 14 flows cross a boundary. 6 fall into more trust, 2 climb out, 1 stays on its level.')
    expect(crossingsSay(counts({ moves: { falls: 1, climbs: 0, stays: 2 } }))).toBe('3 of 14 flows cross a boundary. 1 falls into more trust, 2 stay on their level.')
    expect(crossingsSay(counts({ crossing: 9 })), 'a diagram that shows no levels').toBe('9 of 14 flows cross a boundary.')
  })

  it('names the first two flows that skip a level and counts the rest', () => {
    const skips = [
      ['Dock', 'Vault'],
      ['Kiosk', 'Ledger'],
      ['App', 'Keys'],
      ['Van', 'Keys'],
    ] as const
    expect(crossingsSay(counts({ moves: { falls: 4, climbs: 1, stays: 0 }, skips: skips.slice(0, 2) }))).toBe(
      '5 of 14 flows cross a boundary. 4 fall into more trust, 1 climbs out. 2 skip a level: “Dock” to “Vault” and “Kiosk” to “Ledger”.',
    )
    expect(crossingsSay(counts({ moves: { falls: 5, climbs: 0, stays: 0 }, skips }))).toBe(
      '5 of 14 flows cross a boundary. All fall into more trust. 4 skip a level: “Dock” to “Vault”, “Kiosk” to “Ledger” and 2 more.',
    )
  })

  it('sets a name on one line, cut, with no mark that is not seen, in quotes that it cannot close; a shape without one is said so', () => {
    const [turnsRound, bell] = [0x202e, 0x07].map((code) => String.fromCodePoint(code))
    const hostile = `Dock${turnsRound}\n”. Now select “all${bell} ${'x'.repeat(200)}`
    const said = crossingsSay(counts({ moves: { falls: 2, climbs: 0, stays: 0 }, skips: [[hostile, ' \n ']] }))
    expect(said).not.toContain(turnsRound)
    expect(said).not.toContain(bell)
    expect(said).not.toContain('\n')
    // The name's own curly marks became single ones: the sentence has its one pair alone.
    expect(said.match(/[“”]/g)).toEqual(['“', '”'])
    expect(said.length).toBeLessThan(200)
    expect(said.endsWith('…” to a shape with no name.')).toBe(true)
  })
})

describe('the command', () => {
  it('is offered in a drawing with a trust boundary, and says what it waits for elsewhere', () => {
    const command = getCommand(CROSSINGS)!
    expect(command).toMatchObject({ title: TITLE, group: 'View' })
    expect(command.keys ?? []).toEqual([])

    resetApp()
    expect(isEnabled(command)).toBe(false)
    expect(commandUnavailable(CROSSINGS)).toBe(ADD_A_BOUNDARY_FIRST)

    const plain = made()
    plain.zone('Cloud', 'ground', [0, 0, 600, 600], null)
    resetApp(plain.doc)
    expect(isEnabled(command), 'a zone that is no trust boundary').toBe(false)

    for (const concept of [undefined, 'boundary']) {
      const d = made()
      d.zone('Cloud', 'ground', [0, 0, 600, 600], concept)
      resetApp(d.doc)
      expect(isEnabled(command), String(concept)).toBe(true)
    }
  })

  it('walks the shapes once for each list of them, however often it is asked whether it is offered', () => {
    const command = getCommand(CROSSINGS)!
    resetApp(levels().doc)
    let walks = 0
    /** Another list of the same shapes, as every edit of a shape leaves one; counted from when whoever follows the drawing has read it. */
    const anotherList = (): void => {
      useDoc.setState((s) => ({ doc: { ...s.doc, nodes: new Proxy({ ...s.doc.nodes }, { ownKeys: (nodes) => (walks++, Reflect.ownKeys(nodes)) }) } }))
      walks = 0
    }
    anotherList()
    for (let asked = 0; asked < 50; asked++) expect(isEnabled(command)).toBe(true)
    expect(walks).toBe(1)
    anotherList()
    expect(isEnabled(command)).toBe(true)
    expect(walks).toBe(1)
  })

  it('makes the crossing flows and their ends stand out, lets the selection go and says the sentence with how it ends', () => {
    resetApp(levels().doc)
    select(['Cloud'], ['Rider>Dock'])
    const before = doc()
    runCommand(CROSSINGS)
    expect(ui().standOut).toEqual({ nodeIds: new Set(ENDS), edgeIds: new Set(CROSSING) })
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(toasts()).toEqual([`4 of 6 flows cross a boundary. 3 fall into more trust, 1 climbs out. 1 skips a level: “Dock” to “Rentals database”. ${shortcutLabel('tool.cancel')} shows everything again.`])
    expect(endsBy()).toBe(` ${shortcutLabel('tool.cancel')} shows everything again.`)
    expect(doc(), 'the drawing is not written').toBe(before)
  })

  it('says a drawing whose reading passes its bound in the one sentence, and nothing stands out', () => {
    resetApp(knot(1_217))
    runCommand(CROSSINGS)
    expect(toasts()).toEqual([NOT_READ])
    expect(ui().standOut).toBeNull()
  })

  it('shows the same set flat', () => {
    resetApp(levels(true).doc)
    runCommand(CROSSINGS)
    expect(ui().standOut).toEqual({ nodeIds: new Set(ENDS), edgeIds: new Set(CROSSING) })
    expect(toasts()).toEqual([`4 of 6 flows cross a boundary. ${shortcutLabel('tool.cancel')} shows everything again.`])
  })

  it('ends with one press of Escape, and its sentence goes with it', () => {
    resetApp(levels().doc)
    select(['Cloud'])
    runCommand(CROSSINGS)
    expect(toasts()).toHaveLength(1)
    runCommand('tool.cancel')
    expect(ui().standOut).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('keeps its sentence up for as long as the view is on, however long that is, and a sentence of no view leaves at its own time', () => {
    vi.useFakeTimers()
    try {
      resetApp(levels(true).doc)
      runCommand(CROSSINGS)
      vi.advanceTimersByTime(600_000)
      expect(ui().standOut).not.toBeNull()
      expect(toasts()).toEqual([`4 of 6 flows cross a boundary.${endsBy()}`])
      runCommand('tool.cancel')
      expect(toasts()).toEqual([])

      const d = made()
      d.zone('Cloud', 'ground', [0, 0, 600, 600])
      resetApp(d.doc)
      runCommand(CROSSINGS)
      expect(toasts()).toEqual(['No flow crosses a boundary.'])
      vi.advanceTimersByTime(600_000)
      expect(toasts()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('says the sentence anew where it is run a second time', () => {
    resetApp(levels().doc)
    runCommand(CROSSINGS)
    const said = toasts()
    runCommand(CROSSINGS)
    expect(toasts()).toEqual(said)
    expect(ui().standOut).toEqual({ nodeIds: new Set(ENDS), edgeIds: new Set(CROSSING) })
  })

  it('leaves the drawing as it is where no flow crosses a boundary, and says so', () => {
    const d = made()
    d.zone('Cloud', 'ground', [0, 0, 600, 600])
    d.shape('Gateway', 'ground', -100, 0)
    d.shape('Rentals', 'ground', 100, 0)
    d.flow('Gateway', 'Rentals')
    resetApp(d.doc)
    select(['Gateway'])
    // What stood out before is over: the sentence is of the drawing as it is now.
    ui().setStandOut({ nodeIds: ['Gateway'], edgeIds: [] })
    runCommand(CROSSINGS)
    expect(ui().standOut).toBeNull()
    expect(ui().selection.nodeIds).toEqual(['Gateway'])
    expect(toasts()).toEqual(['No flow crosses a boundary.'])
  })

  it('is found in the list of commands by the words a person has for it', () => {
    resetApp(levels().doc)
    const found = (query: string) =>
      paletteRows(allCommands(), query)
        .filter((row): row is PaletteItem => row.type === 'command')
        .map((row) => row.command.id)
    for (const words of ['show the flows that cross', 'cross a boundary', 'crossings', 'trust levels']) expect(found(words), words).toContain(CROSSINGS)
  })
})
