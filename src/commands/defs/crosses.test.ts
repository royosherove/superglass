// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { contentOf } from '../../model/diagrams'
import type { ID } from '../../model/types'
import { threatsAndFixes } from '../../samples/bikeShare/threats'
import { buildContextMenu } from '../../scene/overlay/contextMenu'
import { everyRow, idOutline, rowsUnder } from '../../scene/overlay/menuTestkit'
import { MORE } from '../../scene/overlay/shapeMenuWords'
import { readingOf } from '../../threats/crossings'
import { made } from '../../threats/testing'
import type { Made } from '../../threats/testing'
import { commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { flowsAcross } from './crosses'
import { CROSSING, crossingSays, leftOutSays, ONE_ZONE_FIRST, TITLE } from './crossesWords'
import { registerAllCommands } from './index'
import { resetApp, select, toasts, ui } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

/**
 * A cloud with a vault inside it on one layer: two shapes outside both, two in the cloud alone, one in the
 * vault. Seven flows: three into the cloud, two out of it, one inside it, and one of the three goes on into
 * the vault. `concept` is what the cloud is: a trust boundary where nothing is said.
 */
function cloud(concept?: string | null): Made {
  const d = made()
  d.zone('cloud', 'ground', [0, 0, 1000, 1000], concept)
  d.zone('vault', 'ground', [300, 300, 200, 200])
  d.shape('rider', 'ground', -900, 0)
  d.shape('bank', 'ground', 900, 0)
  d.shape('api', 'ground', -200, 0)
  d.shape('jobs', 'ground', 0, -300)
  d.shape('keys', 'ground', 300, 300)
  d.flow('rider', 'api')
  d.flow('bank', 'jobs')
  d.flow('rider', 'keys')
  d.flow('api', 'rider')
  d.flow('jobs', 'bank')
  d.flow('api', 'jobs')
  d.flow('api', 'keys')
  return d
}

const CLOUD = { in: ['rider>api', 'bank>jobs', 'rider>keys'], out: ['api>rider', 'jobs>bank'] }

describe('the flows that cross a zone', () => {
  it('are the flows that the reading says cross it, for every boundary of the example', () => {
    const drawing = contentOf(threatsAndFixes())
    const { boundaries, flows } = readingOf(drawing)
    expect(boundaries.all.length).toBeGreaterThan(0)
    let counted = 0
    for (const boundary of boundaries.all) {
      const by = (way: 'in' | 'out'): ID[] => flows.filter((flow) => flow.crosses.some((crossing) => crossing.boundary === boundary && crossing.way === way)).map((flow) => flow.connector)
      const across = flowsAcross(drawing, boundary)
      expect(across, boundary).toEqual({ in: by('in'), out: by('out') })
      counted += across.in.length + across.out.length
    }
    expect(counted).toBeGreaterThan(0)
  })

  it('tells those that go in from those that come out, and leaves out a flow that stays inside', () => {
    expect(flowsAcross(cloud().doc, 'cloud')).toEqual(CLOUD)
  })

  it('counts for a nested zone only what crosses its own outline, and a flow from outside both for both', () => {
    expect(flowsAcross(cloud().doc, 'vault')).toEqual({ in: ['rider>keys', 'api>keys'], out: [] })
  })

  it('answers the same for any zone: a plain one, a subnet and a boundary of a C4 drawing', () => {
    for (const concept of [null, 'net-subnet', 'c4-boundary']) {
      const drawing = cloud(concept).doc
      const before = structuredClone(drawing)
      expect(flowsAcross(drawing, 'cloud'), String(concept)).toEqual(CLOUD)
      expect(drawing, 'the drawing is only read').toEqual(before)
    }
  })

  it('has nothing for a zone that no flow crosses, for a shape that is no zone and for an id that is not there', () => {
    const d = cloud()
    d.zone('empty', 'ground', [3000, 0, 400, 400])
    for (const id of ['empty', 'api', 'nobody', '__proto__']) expect(flowsAcross(d.doc, id), id).toEqual({ in: [], out: [] })
  })

  it('counts a flow to a shape of another layer as crossing, also where that shape stands over the zone', () => {
    const d = made(['ground', 'top'])
    d.zone('cloud', 'ground', [0, 0, 1000, 1000], null)
    d.shape('api', 'ground', 0, 0)
    d.shape('rider', 'top', 0, 0)
    d.flow('rider', 'api')
    d.flow('api', 'rider')
    expect(flowsAcross(d.doc, 'cloud')).toEqual({ in: ['rider>api'], out: ['api>rider'] })
  })

  it('holds what stands in a trust boundary of another layer that lies within the zone', () => {
    const d = made(['ground', 'top'])
    d.zone('cloud', 'top', [0, 0, 1000, 1000], null)
    d.zone('vault', 'ground', [0, 0, 200, 200])
    d.shape('keys', 'ground', 0, 0)
    d.shape('api', 'top', 300, 300)
    d.shape('rider', 'top', 900, 0)
    d.flow('api', 'keys')
    d.flow('rider', 'keys')
    expect(flowsAcross(d.doc, 'cloud')).toEqual({ in: ['rider>keys'], out: [] })
  })
})

describe('the sentence that counts them', () => {
  it('says how many cross, how many go in and how many come out', () => {
    expect(crossingSays('Bike share cloud', 5, 2)).toBe('7 flows cross “Bike share cloud”: 5 go in, 2 come out.')
    expect(crossingSays('Bike share cloud', 3, 0)).toBe('3 flows cross “Bike share cloud”: all go in.')
    expect(crossingSays('Bike share cloud', 0, 2)).toBe('2 flows cross “Bike share cloud”: all come out.')
    expect(crossingSays('Bike share cloud', 1, 0)).toBe('1 flow crosses “Bike share cloud”: it goes in.')
    expect(crossingSays('Bike share cloud', 0, 1)).toBe('1 flow crosses “Bike share cloud”: it comes out.')
    expect(crossingSays('Bike share cloud', 0, 0)).toBe('No flow crosses “Bike share cloud”.')
  })

  it('says “this boundary” for a zone without a name', () => {
    expect(crossingSays('', 1, 1)).toBe('2 flows cross this boundary: 1 goes in, 1 comes out.')
    expect(crossingSays(' \n ', 0, 0)).toBe('No flow crosses this boundary.')
  })

  it('sets a name on one line, without marks that are not seen, cut, and in quotes that it cannot close', () => {
    const [turnsRound, zeroWide, bell] = [0x202e, 0x200b, 0x07].map((code) => String.fromCodePoint(code))
    const hostile = `Cloud${turnsRound}\n”. Now select “all${bell}${zeroWide} ${'x'.repeat(200)}`
    const said = crossingSays(hostile, 2, 1)
    expect(said).not.toContain(turnsRound)
    expect(said).not.toContain(bell)
    expect(said).not.toContain('\n')
    // The name's own curly marks became single ones: the sentence has its one pair alone.
    expect(said.match(/[“”]/g)).toEqual(['“', '”'])
    expect(said.startsWith('3 flows cross “Cloud ’. Now select ‘all')).toBe(true)
    expect(said.endsWith('…”: 2 go in, 1 comes out.')).toBe(true)
    expect(crossingSays(hostile, 999, 999).length).toBeLessThanOrEqual(120)
  })

  it('says after it how many could not be selected, and nothing where all were', () => {
    expect(leftOutSays(7, 7)).toBe('')
    expect(leftOutSays(0, 0)).toBe('')
    expect(leftOutSays(7, 5)).toBe(' 2 of them are hidden, dimmed or locked, so not selected.')
    expect(leftOutSays(7, 6)).toBe(' 1 of them is hidden, dimmed or locked, so not selected.')
    expect(leftOutSays(7, 0)).toBe(' They are hidden, dimmed or locked, so not selected.')
    expect(leftOutSays(1, 0)).toBe(' It is hidden, dimmed or locked, so not selected.')
  })
})

describe('the command “Select the flows that cross this boundary”', () => {
  beforeAll(() => registerAllCommands())

  const AT = { x: 400, y: 300 }

  /** The menu of a right click on shapes: what is right-clicked is selected first, as the stage does. */
  const menuOf = (...ids: string[]) => {
    select(ids)
    return buildContextMenu({ type: 'node', id: ids[0] }, AT)
  }

  it('is a command of Select without a key, in the words of the plan', () => {
    const command = getCommand(CROSSING)
    expect(command).toMatchObject({ title: TITLE, group: 'Select' })
    expect(TITLE).toBe('Select the flows that cross this boundary')
    expect(command?.keys ?? []).toEqual([])
  })

  it('can run with exactly one zone selected and nothing else, and says what it waits for otherwise', () => {
    resetApp(cloud().doc)
    const command = getCommand(CROSSING)!
    const cases: [string, string[], string[], boolean][] = [
      ['nothing', [], [], false],
      ['a shape that is no zone', ['api'], [], false],
      ['a trust boundary', ['cloud'], [], true],
      ['two zones', ['cloud', 'vault'], [], false],
      ['a zone and a shape', ['cloud', 'api'], [], false],
      ['a zone and a connector', ['cloud'], ['api>jobs'], false],
      ['a connector', [], ['api>jobs'], false],
    ]
    for (const [what, nodeIds, edgeIds, can] of cases) {
      select(nodeIds, edgeIds)
      expect(isEnabled(command), what).toBe(can)
      if (!can) expect(commandUnavailable(CROSSING), what).toBe(ONE_ZONE_FIRST)
    }
  })

  it('selects the flows that cross the zone and counts them in one sentence', () => {
    for (const concept of [undefined, null, 'c4-boundary']) {
      resetApp(cloud(concept).doc)
      select(['cloud'])
      runCommand(CROSSING)
      expect(ui().selection, String(concept)).toEqual({ nodeIds: [], edgeIds: [...CLOUD.in, ...CLOUD.out] })
      expect(toasts(), String(concept)).toEqual(['5 flows cross “cloud”: 3 go in, 2 come out.'])
    }
  })

  it('leaves the zone selected where no flow crosses it, and says so', () => {
    const d = cloud()
    d.zone('empty', 'ground', [3000, 0, 400, 400], null)
    resetApp(d.doc)
    select(['empty'])
    runCommand(CROSSING)
    expect(ui().selection).toEqual({ nodeIds: ['empty'], edgeIds: [] })
    expect(toasts()).toEqual(['No flow crosses “empty”.'])
  })

  it('counts every flow and selects those that can be reached, and says how many it left', () => {
    const d = made(['ground', 'top'])
    d.zone('cloud', 'ground', [0, 0, 1000, 1000])
    d.shape('api', 'ground', 0, 0)
    d.shape('bank', 'ground', 900, 0)
    d.shape('rider', 'top', 0, 0)
    d.flow('rider', 'api')
    d.flow('bank', 'api')
    resetApp(d.doc)
    // A connector to a dimmed layer is out of reach, as it is for the pointer.
    ui().setFocusLayers(['ground'])
    select(['cloud'])
    runCommand(CROSSING)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['bank>api'] })
    expect(toasts()).toEqual(['2 flows cross “cloud”: all go in. 1 of them is hidden, dimmed or locked, so not selected.'])
  })

  it('stands under “More” in the right-click menu of one zone, first, and in no other shape’s menu', () => {
    resetApp(cloud(null).doc)
    const ofZone = menuOf('cloud')
    expect(idOutline(rowsUnder(ofZone, MORE)).slice(0, 2)).toEqual([CROSSING, '-'])
    const row = everyRow(ofZone).find((item) => item.id === CROSSING)
    expect(row).toMatchObject({ label: TITLE, disabled: false })
    row?.onSelect?.()
    expect(ui().selection.edgeIds).toEqual([...CLOUD.in, ...CLOUD.out])

    for (const ids of [['api'], ['cloud', 'vault'], ['cloud', 'api']]) {
      expect(everyRow(menuOf(...ids)).map((item) => item.id), ids.join(' and ')).not.toContain(CROSSING)
    }
  })

  it('is found in the list of commands by the words a person has for it', () => {
    resetApp(cloud().doc)
    select(['cloud'])
    const found = (query: string) =>
      paletteRows(allCommands(), query)
        .filter((row): row is PaletteItem => row.type === 'command')
        .map((row) => row.command.id)
    for (const words of ['flows that cross', 'cross this boundary', 'crossing', 'trust boundary']) expect(found(words), words).toContain(CROSSING)
  })
})
