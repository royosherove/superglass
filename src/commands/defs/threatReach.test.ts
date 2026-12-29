// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { contentOf } from '../../model/diagrams'
import type { DiagramContent, ID } from '../../model/types'
import { threatsByTrust } from '../../samples/bikeShare/threatsByTrust'
import { buildContextMenu } from '../../scene/overlay/contextMenu'
import { everyRow, idOutline, rowsUnder } from '../../scene/overlay/menuTestkit'
import { MORE } from '../../scene/overlay/shapeMenuWords'
import { reachShownBy } from '../../scene/reach/shownReach'
import { useDoc } from '../../store/docStore'
import { reachOf } from '../../threats/reach'
import type { ReachWay } from '../../threats/reach'
import { made } from '../../threats/testing'
import type { Made } from '../../threats/testing'
import { BROWSER_KEYS } from '../browserKeys'
import { commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, canonicalChord, formatChord, getCommand, isEnabled, runCommand, setSingleKeysEnabled, shortcutLabel } from '../registry'
import { CROSSING } from './crossesWords'
import { registerAllCommands } from './index'
import { endsBy } from './standsOutSaid'
import { drawnAsFile, showLaterNames } from '../phaseShownTestkit'
import { doc, LONG_NAME, resetApp, select, toasts, ui } from './testkit'
import { standsOutFor, toldOf } from './threatReach'
import { BOUNDARY_FIRST, NOT_A_ZONE, ONE_SHAPE_FIRST, REACH, REACH_FIRST, reachSays, reachStepSays, STEP, STEP_KEYS, STEP_TITLE, stepsBy, TITLE, TWO_STEPS_FIRST } from './threatReachWords'
import type { StepWay } from './threatReachWords'
import { CROSSINGS } from './threatsWords'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const WAYS: readonly ReachWay[] = ['from', 'to']

/**
 * Two storeys with a trust boundary on each: a rider on top, under them a gate that checks, an api and a
 * store. The rider asks the api through the gate, the api writes to the store, and a kiosk on top writes to
 * the store past the gate.
 */
function storeys(): Made {
  const d = made(['vault', 'street'])
  d.zone('outside', 'street', [0, 0, 1000, 1000])
  d.zone('inside', 'vault', [2000, 0, 1000, 1000])
  d.shape('rider', 'street', -300, 0)
  d.shape('kiosk', 'street', 300, 0)
  d.shape('gate', 'vault', 1700, 0)
  d.shape('api', 'vault', 2000, 0)
  d.shape('store', 'vault', 2300, 0)
  d.doc.nodes.gate.concept = 'access-policy'
  d.flow('rider', 'gate')
  d.flow('gate', 'api')
  d.flow('api', 'store')
  d.flow('kiosk', 'store')
  return d
}

/** The example of trust storeys, and its shapes by the names a person reads. */
function example(): { drawing: DiagramContent; id: (name: string) => ID } {
  const drawing = contentOf(threatsByTrust())
  const id = (name: string): ID => {
    const found = Object.values(drawing.nodes).find((shape) => shape.label === name)
    if (!found) throw new Error(`The example has no shape “${name}”`)
    return found.id
  }
  return { drawing, id }
}

afterEach(drawnAsFile)

describe('the sentence of a reach', () => {
  it('says how many shapes in how many steps, how deep, and what stopped it, in the words of the plan', () => {
    const gateway = { way: 'from', name: 'Gateway', shapes: 6, steps: 3, depth: { layer: 'Data tier', deeper: true } } as const
    expect(reachSays({ ...gateway, checks: 2 })).toBe('From “Gateway”: 6 shapes in 3 steps, down to “Data tier”. Stopped by 2 checks.')
    expect(reachSays({ ...gateway, checks: 0 })).toBe('From “Gateway”: 6 shapes in 3 steps, down to “Data tier”. Nothing on the drawing stops it.')
    expect(reachSays({ ...gateway, shapes: 1, steps: 1, checks: 1 })).toBe('From “Gateway”: 1 shape in 1 step, down to “Data tier”. Stopped by 1 check.')
  })

  it('says “not below” where the reach gets no deeper than the layer it began on, and no layer where none is told', () => {
    const app = { way: 'from', name: 'App', shapes: 2, steps: 1, checks: 0 } as const
    expect(reachSays({ ...app, depth: { layer: 'Outside', deeper: false } })).toBe('From “App”: 2 shapes in 1 step, not below “Outside”. Nothing on the drawing stops it.')
    expect(reachSays(app)).toBe('From “App”: 2 shapes in 1 step. Nothing on the drawing stops it.')
    expect(reachSays({ ...app, depth: { layer: ' ', deeper: true } })).toBe('From “App”: 2 shapes in 1 step, down to a layer without a name. Nothing on the drawing stops it.')
  })

  it('turned round, says how many shapes reach the shape', () => {
    expect(reachSays({ way: 'to', name: 'Rentals database', shapes: 5, steps: 3, checks: 1 })).toBe('To “Rentals database”: 5 shapes in 3 steps. Stopped by 1 check.')
    expect(reachSays({ way: 'to', name: 'Rentals database', shapes: 1, steps: 1, checks: 0 })).toBe('To “Rentals database”: 1 shape in 1 step. Nothing on the drawing stops it.')
  })

  it('says that nothing is reached along the lines, and the checks that stopped the reach at once', () => {
    expect(reachSays({ way: 'from', name: 'Audit log', shapes: 0, steps: 0, checks: 0 })).toBe('From “Audit log”: nothing can be reached along the lines.')
    expect(reachSays({ way: 'to', name: 'Rider', shapes: 0, steps: 0, checks: 0 })).toBe('To “Rider”: nothing can reach it along the lines.')
    expect(reachSays({ way: 'from', name: 'Gateway', shapes: 0, steps: 0, checks: 1 })).toBe('From “Gateway”: nothing can be reached along the lines. Stopped by 1 check.')
    expect(reachSays({ way: 'from', name: '', shapes: 0, steps: 0, checks: 0 })).toBe('From this shape: nothing can be reached along the lines.')
  })

  it('sets the names on one line, without marks that are not seen, cut, and in quotes that they cannot close', () => {
    const [turnsRound, zeroWide, bell] = [0x202e, 0x200b, 0x07].map((code) => String.fromCodePoint(code))
    const hostile = `Api${turnsRound}\n”. Now open “all${bell}${zeroWide} ${'x'.repeat(200)}`
    const said = reachSays({ way: 'from', name: hostile, shapes: 9999, steps: 9999, checks: 0, depth: { layer: hostile, deeper: false } })
    for (const mark of [turnsRound, bell, '\n']) expect(said).not.toContain(mark)
    // The names' own curly marks became single ones: the sentence has its two pairs alone.
    expect(said.match(/[“”]/g)).toEqual(['“', '”', '“', '”'])
    expect(said.startsWith('From “Api ’. Now open ‘all')).toBe(true)
    expect(said.endsWith('…”. Nothing on the drawing stops it.')).toBe(true)
    expect(said.length).toBeLessThanOrEqual(120)
    expect(reachSays({ way: 'from', name: hostile, shapes: 9999, steps: 9999, checks: 9999, depth: { layer: hostile, deeper: true } }).length).toBeLessThanOrEqual(120)
  })
})

describe('what is told and what stands out of a reach', () => {
  it('are the figures of the reading, for every shape of the example and both ways', () => {
    const { drawing } = example()
    let asked = 0
    for (const shape of Object.keys(drawing.nodes)) {
      for (const way of WAYS) {
        const reach = reachOf(drawing, shape, way)!
        const told = toldOf(drawing, reach)
        expect(told, `${way} ${shape}`).toMatchObject({ way, name: drawing.nodes[shape].label, shapes: reach.reached.length, checks: reach.stopped.length })
        expect(told.steps, `${way} ${shape}`).toBe(Math.max(0, ...reach.reached.map((one) => one.step)))
        const shown = standsOutFor(reach)
        expect(shown.start).toBe(shape)
        expect(new Set(shown.nodeIds), `${way} ${shape}`).toEqual(new Set([shape, ...reach.reached.map((one) => one.shape), ...reach.stopped.map((one) => one.shape)]))
        expect(new Set(shown.edgeIds), `${way} ${shape}`).toEqual(new Set([...reach.reached, ...reach.stopped].flatMap((one) => one.by)))
        expect(shown.edgeIds.length, 'a flow is named once').toBe(new Set(shown.edgeIds).size)
        asked++
      }
    }
    expect(asked).toBe(2 * Object.keys(drawing.nodes).length)
  })

  it('reads, on the example, as a person would say it', () => {
    const { drawing, id } = example()
    const says = (name: string, way: ReachWay): string => reachSays(toldOf(drawing, reachOf(drawing, id(name), way)!))
    expect(says('Dock', 'from')).toBe('From “Dock”: 1 shape in 1 step, down to “Data tier”. Nothing on the drawing stops it.')
    expect(says('Rider', 'from')).toBe('From “Rider”: 2 shapes in 2 steps, down to “Bike share cloud”. Stopped by 1 check.')
    expect(says('Gateway', 'from')).toBe('From “Gateway”: nothing can be reached along the lines. Stopped by 1 check.')
    expect(says('Rentals', 'from')).toBe('From “Rentals”: 4 shapes in 2 steps, down to “Data tier”. Nothing on the drawing stops it.')
    expect(says('Rentals database', 'to')).toBe('To “Rentals database”: 2 shapes in 1 step. Stopped by 1 check.')
    expect(says('Rider', 'to')).toBe('To “Rider”: nothing can reach it along the lines.')
  })

  it('names no layer in a drawing of one layer', () => {
    const d = made()
    d.zone('cloud', 'ground', [0, 0, 1000, 1000])
    d.shape('api', 'ground', 0, 0)
    d.shape('jobs', 'ground', 300, 0)
    d.flow('api', 'jobs')
    expect(toldOf(d.doc, reachOf(d.doc, 'api', 'from')!)).toEqual({ way: 'from', name: 'api', shapes: 1, steps: 1, checks: 0 })
  })

  it('leaves the drawing as it was', () => {
    const drawing = storeys().doc
    const before = structuredClone(drawing)
    for (const way of WAYS) {
      const reach = reachOf(drawing, 'rider', way)!
      standsOutFor(reach)
      toldOf(drawing, reach)
    }
    expect(drawing).toEqual(before)
  })
})

describe('the commands “What can be reached from here” and “What can reach this”', () => {
  beforeAll(() => registerAllCommands())

  const AT = { x: 400, y: 300 }

  /** The menu of a right click on shapes: what is right-clicked is selected first, as the stage does. */
  const menuOf = (...ids: string[]) => {
    select(ids)
    return buildContextMenu({ type: 'node', id: ids[0] }, AT)
  }

  /** The same storeys with plain zones: a drawing that holds no trust boundary. */
  function withoutBoundary(): Made {
    const d = storeys()
    for (const zone of ['outside', 'inside']) delete d.doc.nodes[zone].concept
    return d
  }

  it('are two commands of View without a key, in the words of the plan', () => {
    expect(TITLE).toEqual({ from: 'What can be reached from here', to: 'What can reach this' })
    for (const way of WAYS) {
      const command = getCommand(REACH[way])
      expect(command, way).toMatchObject({ title: TITLE[way], group: 'View' })
      expect(command?.keys ?? [], way).toEqual([])
    }
  })

  it('can run with one shape alone that is no zone, in a drawing with a trust boundary, and say what they wait for otherwise', () => {
    resetApp(storeys().doc)
    const cases: [string, string[], string[], string | null][] = [
      ['nothing', [], [], ONE_SHAPE_FIRST],
      ['a shape', ['api'], [], null],
      ['a check', ['gate'], [], null],
      ['a trust boundary', ['inside'], [], NOT_A_ZONE],
      ['two shapes', ['api', 'store'], [], ONE_SHAPE_FIRST],
      ['a shape and a connector', ['api'], ['api>store'], ONE_SHAPE_FIRST],
      ['a connector', [], ['api>store'], ONE_SHAPE_FIRST],
    ]
    for (const way of WAYS) {
      for (const [what, nodeIds, edgeIds, waitsFor] of cases) {
        select(nodeIds, edgeIds)
        expect(isEnabled(getCommand(REACH[way])!), `${way}, ${what}`).toBe(waitsFor === null)
        expect(commandUnavailable(REACH[way]) ?? null, `${way}, ${what}`).toBe(waitsFor)
      }
    }
  })

  it('cannot run in a drawing that holds no trust boundary, and say so', () => {
    resetApp(withoutBoundary().doc)
    select(['api'])
    for (const way of WAYS) {
      expect(isEnabled(getCommand(REACH[way])!), way).toBe(false)
      expect(commandUnavailable(REACH[way]), way).toBe(BOUNDARY_FIRST)
      runCommand(REACH[way])
    }
    expect(ui().standOut).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('make the shape, what it reaches, the check that stopped it and their flows stand out, with the shape as the start, and say the sentence', () => {
    resetApp(storeys().doc)
    select(['rider'])
    runCommand(REACH.from)
    expect(ui().standOut).toEqual({ nodeIds: new Set(['rider', 'gate']), edgeIds: new Set(['rider>gate']), start: 'rider' })
    expect(toasts()).toEqual([`From “rider”: nothing can be reached along the lines. Stopped by 1 check.${endsBy()}`])

    resetApp(storeys().doc)
    select(['kiosk'])
    runCommand(REACH.from)
    expect(ui().standOut).toEqual({ nodeIds: new Set(['kiosk', 'store']), edgeIds: new Set(['kiosk>store']), start: 'kiosk' })
    expect(toasts()).toEqual([`From “kiosk”: 1 shape in 1 step, down to “vault”. Nothing on the drawing stops it.${endsBy()}`])
  })

  it('name the shape as the stage draws it, for the whole reach and for one step of it', () => {
    resetApp(storeys().doc)
    showLaterNames({ store: 'Night vault' })
    select(['store'])
    runCommand(REACH.to)
    expect(toasts().at(-1)).toContain('To “Night vault”: ')
    runCommand(STEP.on)
    expect(toasts().at(-1)).toContain('“Night vault”')
  })

  it('turned round, make what reaches the shape stand out', () => {
    resetApp(storeys().doc)
    select(['store'])
    runCommand(REACH.to)
    expect(ui().standOut).toEqual({ nodeIds: new Set(['store', 'api', 'kiosk', 'gate']), edgeIds: new Set(['api>store', 'kiosk>store', 'gate>api']), start: 'store' })
    expect(toasts()).toEqual([`To “store”: 2 shapes in 1 step. Stopped by 1 check.${stepsBy(true)}${endsBy()}`])
  })

  it('let the selection go, so that one Escape ends the view; nothing of the drawing is written', () => {
    const drawing = storeys().doc
    resetApp(drawing)
    const before = structuredClone(ui().selection)
    select(['api'])
    runCommand(REACH.from)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(before).toEqual({ nodeIds: [], edgeIds: [] })
    runCommand('tool.cancel')
    expect(ui().standOut).toBeNull()
    expect(contentOf(drawing).nodes).toEqual(storeys().doc.nodes)
  })

  it('keep the sentence up through a selection, with the key that ends the view after it', () => {
    resetApp(storeys().doc)
    select(['kiosk'])
    runCommand(REACH.from)
    select(['api'])
    expect(toasts()).toEqual([`From “kiosk”: 1 shape in 1 step, down to “vault”. Nothing on the drawing stops it. ${shortcutLabel('tool.cancel')} shows everything again.`])
  })

  it('keep the sentence up for as long as the view is on, however long that is', () => {
    vi.useFakeTimers()
    try {
      resetApp(storeys().doc)
      select(['kiosk'])
      runCommand(REACH.from)
      vi.advanceTimersByTime(600_000)
      expect(ui().standOut).not.toBeNull()
      expect(toasts()).toEqual([`From “kiosk”: 1 shape in 1 step, down to “vault”. Nothing on the drawing stops it.${endsBy()}`])
      runCommand('tool.cancel')
      expect(toasts()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('take the sentence back when Escape ends the view', () => {
    resetApp(storeys().doc)
    select(['kiosk'])
    runCommand(REACH.from)
    expect(toasts()).toHaveLength(1)
    runCommand('tool.cancel')
    expect(ui().standOut).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('take the sentence back when another command ends the set: the reach of another shape, the flows that cross a boundary', () => {
    resetApp(storeys().doc)
    select(['api'])
    runCommand(REACH.from)
    const first = toasts()
    expect(first).toHaveLength(1)
    select(['store'])
    runCommand(REACH.to)
    expect(toasts()).toEqual([`To “store”: 2 shapes in 1 step. Stopped by 1 check.${stepsBy(true)}${endsBy()}`])
    runCommand(CROSSINGS)
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0]).not.toContain('“store”')
    expect(toasts()).not.toEqual(first)
  })

  it('say the sentence and the key that ends the view in 150 letters at the most, whatever the names', () => {
    const d = storeys()
    d.doc.nodes.kiosk.label = LONG_NAME
    d.doc.layers.find((layer) => layer.id === 'vault')!.name = LONG_NAME
    resetApp(d.doc)
    select(['kiosk'])
    runCommand(REACH.from)
    const [said] = toasts()
    expect(said).toMatch(/^From “L+…”: 1 shape in 1 step, down to “L+…”\. Nothing on the drawing stops it\. \S+ shows everything again\.$/)
    expect(said.length).toBeLessThanOrEqual(150)
  })

  it('show the reach of another shape of the set when asked again, in place of the first', () => {
    resetApp(storeys().doc)
    select(['api'])
    runCommand(REACH.from)
    select(['store'])
    runCommand(REACH.to)
    expect(ui().standOut?.start).toBe('store')
    expect(ui().standOut?.nodeIds.has('kiosk')).toBe(true)
  })

  it('stand under “More” in the right-click menu of one shape, first, and in no menu of a zone, of two shapes or of a drawing without a trust boundary', () => {
    resetApp(storeys().doc)
    const ofShape = menuOf('api')
    expect(idOutline(rowsUnder(ofShape, MORE)).slice(0, 3)).toEqual([REACH.from, REACH.to, '-'])
    for (const way of WAYS) expect(everyRow(ofShape).find((item) => item.id === REACH[way]), way).toMatchObject({ label: TITLE[way], disabled: false })
    everyRow(ofShape)
      .find((item) => item.id === REACH.to)
      ?.onSelect?.()
    expect(ui().standOut?.start).toBe('api')

    const ids = (...selected: string[]): (string | undefined)[] => everyRow(menuOf(...selected)).map((item) => item.id)
    expect(idOutline(rowsUnder(menuOf('inside'), MORE)).slice(0, 2), 'a zone keeps its one row').toEqual([CROSSING, '-'])
    for (const selected of [['inside'], ['api', 'store']]) for (const way of WAYS) expect(ids(...selected), selected.join(' and ')).not.toContain(REACH[way])
    resetApp(withoutBoundary().doc)
    for (const way of WAYS) expect(ids('api'), 'no trust boundary').not.toContain(REACH[way])
  })

  it('are found in the list of commands by the words a person has for them', () => {
    resetApp(storeys().doc)
    select(['api'])
    const found = (query: string) =>
      paletteRows(allCommands(), query)
        .filter((row): row is PaletteItem => row.type === 'command')
        .map((row) => row.command.id)
    for (const words of ['what can be reached', 'reach', 'trust boundary', 'how deep']) expect(found(words), words).toContain(REACH.from)
    for (const words of ['what can reach this', 'reach', 'trust boundary', 'upstream']) expect(found(words), words).toContain(REACH.to)
  })
})

describe('the reach shown step by step', () => {
  beforeAll(() => registerAllCommands())

  const BY: readonly StepWay[] = ['on', 'back']
  const WHOLE = { nodeIds: new Set(['store', 'api', 'kiosk', 'gate']), edgeIds: new Set(['api>store', 'kiosk>store', 'gate>api']), start: 'store' }
  const FIRST_STEP = { nodeIds: new Set(['store', 'api', 'kiosk']), edgeIds: new Set(['api>store', 'kiosk>store']), start: 'store' }
  /** What the app says of the whole and of the first step; read after the commands are registered, for their keys. */
  const says = () => ({
    whole: `To “store”: 2 shapes in 1 step. Stopped by 1 check. See it step by step (${shortcutLabel(STEP.on)}).${endsBy()}`,
    first: `To “store”, step 1 of 2: 2 shapes so far. One step on (${shortcutLabel(STEP.on)}) or back (${shortcutLabel(STEP.back)}).${endsBy()}`,
  })

  /** What reaches the store of the storeys: the api and the kiosk in one step, and the gate that checks in two. */
  function askWhatReachesTheStore(): void {
    resetApp(storeys().doc)
    select(['store'])
    runCommand(REACH.to)
  }

  it('is two commands of View on the keys that type > and <, which no other command has and no browser keeps, on a Mac and elsewhere, and which are no function keys', () => {
    expect(STEP_TITLE).toEqual({ on: 'Show one step more of the reach', back: 'Show one step less of the reach' })
    expect(STEP_KEYS).toEqual({ on: ['Shift+.'], back: ['Shift+,'] })
    for (const by of BY) {
      expect(getCommand(STEP[by]), by).toMatchObject({ title: STEP_TITLE[by], group: 'View', keys: STEP_KEYS[by] })
      const [chord] = STEP_KEYS[by].map(canonicalChord)
      expect(chord, by).toMatch(/^Shift\+[.,]$/)
      expect(formatChord(chord, 'mac'), by).toBe(by === 'on' ? '⇧.' : '⇧,')
      expect(formatChord(chord, 'other'), by).toBe(by === 'on' ? 'Shift+.' : 'Shift+,')
      const others = allCommands().filter((command) => command.id !== STEP[by] && (command.keys ?? []).some((key) => canonicalChord(key) === chord))
      expect(others.map((command) => command.id), by).toEqual([])
      for (const platform of ['mac', 'other'] as const) expect(BROWSER_KEYS[platform].filter((row) => row.chord === chord), `${by}, ${platform}`).toEqual([])
    }
  })

  it('names, after the whole reach of two steps or more, the key that shows it step by step', () => {
    askWhatReachesTheStore()
    expect(ui().standOut).toEqual(WHOLE)
    expect(toasts()).toEqual([says().whole])
    expect([stepsBy(true), stepsBy(false)]).toEqual([` See it step by step (${formatChord('Shift+.')}).`, ` One step on (${formatChord('Shift+.')}) or back (${formatChord('Shift+,')}).`])
    expect(reachShownBy(ui().standOut)).toEqual({ shape: 'store', way: 'to', upTo: 2, steps: 2 })
  })

  it('names no key after a reach of one step or of nothing', () => {
    for (const [shape, says] of [
      ['kiosk', 'From “kiosk”: 1 shape in 1 step, down to “vault”. Nothing on the drawing stops it.'],
      ['store', 'From “store”: nothing can be reached along the lines.'],
    ]) {
      resetApp(storeys().doc)
      select([shape])
      runCommand(REACH.from)
      expect(toasts(), shape).toEqual([says + endsBy()])
    }
  })

  it('shows, one step further than the whole reach, its first step: what stands further goes faint with the rest, and the sentence says the step and both keys', () => {
    askWhatReachesTheStore()
    runCommand(STEP.on)
    expect(ui().standOut).toEqual(FIRST_STEP)
    expect(toasts()).toEqual([says().first])
    expect(reachShownBy(ui().standOut)).toEqual({ shape: 'store', way: 'to', upTo: 1, steps: 2 })
  })

  it('goes on to the whole and round again, and back the other way, one sentence at a time', () => {
    askWhatReachesTheStore()
    for (const [by, set, said] of [
      ['on', FIRST_STEP, says().first],
      ['on', WHOLE, says().whole],
      ['on', FIRST_STEP, says().first],
      ['back', WHOLE, says().whole],
      ['back', FIRST_STEP, says().first],
    ] as const) {
      runCommand(STEP[by])
      expect(ui().standOut, by).toEqual(set)
      expect(toasts(), by).toEqual([said])
    }
  })

  it('says a step with the checks met so far, and of the reach along the flows', () => {
    expect(reachStepSays({ way: 'from', name: 'Gateway', step: 2, steps: 3, shapes: 4, checks: 1 })).toBe('From “Gateway”, step 2 of 3: 4 shapes so far. Stopped by 1 check.')
    expect(reachStepSays({ way: 'to', name: '', step: 1, steps: 4, shapes: 1, checks: 2 })).toBe('To this shape, step 1 of 4: 1 shape so far. Stopped by 2 checks.')
  })

  it('cannot run while no reach is shown, or while the reach that is shown has one step, and says what it waits for', () => {
    resetApp(storeys().doc)
    ui().setStandOut(null)
    select(['kiosk'])
    const waits = (reason: string | null, when: string) => {
      for (const by of BY) {
        expect(isEnabled(getCommand(STEP[by])!), `${by}, ${when}`).toBe(reason === null)
        expect(commandUnavailable(STEP[by]) ?? null, `${by}, ${when}`).toBe(reason)
      }
    }
    waits(REACH_FIRST, 'nothing shown')
    runCommand(REACH.from)
    waits(TWO_STEPS_FIRST, 'a reach of one step')
    select(['store'])
    runCommand(REACH.to)
    waits(null, 'a reach of two steps')
    runCommand(CROSSINGS)
    waits(REACH_FIRST, 'the crossing flows shown')
    select(['store'])
    runCommand(REACH.to)
    runCommand('tool.cancel')
    waits(REACH_FIRST, 'after Escape')
  })

  it('ends with one Escape at any step, and takes the sentence back', () => {
    askWhatReachesTheStore()
    runCommand(STEP.on)
    runCommand('tool.cancel')
    expect(ui().standOut).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('asks the reading at every step: a flow taken away since is not in the next step, and nothing of the drawing is written by a step', () => {
    askWhatReachesTheStore()
    const before = JSON.stringify(doc())
    runCommand(STEP.on)
    runCommand(STEP.on)
    expect(JSON.stringify(doc())).toBe(before)
    const { ['gate>api']: _gone, ...edges } = doc().edges
    useDoc.setState({ doc: { ...doc(), edges } })
    runCommand(STEP.back)
    expect(ui().standOut).toEqual(FIRST_STEP)
    expect(toasts()).toEqual([`To “store”: 2 shapes in 1 step. Nothing on the drawing stops it.${endsBy()}`])
    expect(isEnabled(getCommand(STEP.on)!)).toBe(false)
  })

  it('names no key where a person has switched the single keys off: the two commands are in the list', () => {
    setSingleKeysEnabled(false)
    try {
      askWhatReachesTheStore()
      expect(toasts()).toEqual([`To “store”: 2 shapes in 1 step. Stopped by 1 check.${endsBy()}`])
      runCommand(STEP.on)
      expect(toasts()).toEqual([`To “store”, step 1 of 2: 2 shapes so far.${endsBy()}`])
    } finally {
      setSingleKeysEnabled(true)
    }
  })

  it('says a step in 160 letters at the most and the whole reach of several steps in 180, whatever the names', () => {
    const d = storeys()
    d.doc.nodes.store.label = LONG_NAME
    resetApp(d.doc)
    select(['store'])
    runCommand(REACH.to)
    expect(toasts()[0]).toMatch(/^To “L+…”: 2 shapes in 1 step\. Stopped by 1 check\. See it step by step \(\S+\)\. \S+ shows everything again\.$/)
    expect(toasts()[0].length).toBeLessThanOrEqual(180)
    runCommand(STEP.on)
    expect(toasts()[0]).toMatch(/^To “L+…”, step 1 of 2: 2 shapes so far\. One step on \(\S+\) or back \(\S+\)\. \S+ shows everything again\.$/)
    expect(toasts()[0].length).toBeLessThanOrEqual(160)
  })

  it('is found in the list of commands by the words a person has for it', () => {
    askWhatReachesTheStore()
    const found = (query: string) =>
      paletteRows(allCommands(), query)
        .filter((row): row is PaletteItem => row.type === 'command')
        .map((row) => row.command.id)
    for (const words of ['one step more', 'step more of the reach', 'reach further', 'reach deeper']) expect(found(words), words).toContain(STEP.on)
    for (const words of ['one step less', 'step less of the reach', 'reach back']) expect(found(words), words).toContain(STEP.back)
  })
})
