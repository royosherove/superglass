import { keyHint, toast } from '../../../commands/context'
import type { ViewCommandDef } from '../../../commands/defs/factory'
import { openScenario, stageScope, useRun } from '../../../factory'
import type { RunPart } from '../../../factory'
import { LOOK_ORDER } from '../../../factory/observe'
import type { TraceRow } from '../../../factory/observe'
import { hasLoad, isTour } from '../../../model/factory'
import type { StationId } from '../../../model/types'
import { useUI } from '../../../store/uiStore'
import * as actions from './actions'
import { zoomFit, zoomRow } from './dock/zoom'
import { HIGHLIGHT_NEXT, LOOK_NARROWS, LOOK_SHOWS_ALL, lookName, lookTitle, NOTHING_HIGHLIGHTED } from './lookWords'
import { caseInHand, findings, listedWork, pickedRow, reading, traceOfCase } from './reading'
import { useObserve } from './store'
import type { BarsShow, Look, WorkOrder } from './store'
import { COST_NOT_KNOWN, costUnknown } from '../traces/told'

/**
 * The Observe view's own commands (docs/design/ai-factory-spec.md, 2.6 and 11.8). The list begins with the table
 * of 11.8, row by row and in its order; after it come the commands the view had before that table was written
 * and keeps (the looks, the bars by cost, the zoom), which have no chord: the six chords a view may use mean in
 * Observe what they mean in every view. Each command has its title, its chord and its place here, and runs one
 * function of actions.ts or of dock/zoom.ts. `registerViewCommands('observe', observeCommands())` makes every
 * one of them run only while Observe is open; the Factory menu's Observe submenu, the palette and the cheat
 * sheet list them in this order.
 */

/** What a bar's length can mean, in the order "Bars show time or cost" goes round. */
export const BARS_ORDER: readonly BarsShow[] = ['time', 'cost']
/** The orders of the list of all work (11.3). */
export const WORK_ORDERS: readonly WorkOrder[] = ['failures', 'slowest', 'costliest']
/** The two parts of a scenario a run can be of (2.3), as "Reading" in the tab has them. */
const PARTS: readonly RunPart[] = ['lead', 'load']
/** "Pick the first row at the selected shape" opens the traces of this many pieces of work at most to find one. */
const PICK_AMONG = 50

/** "failures first", "slowest first", "costliest first": the id of an order is the word it is said with. */
function orderWords(order: WorkOrder): string {
  return `${order} first`
}

/* ------------------------------------------------------- why a command cannot run */

/** The reason every command that needs a run gives without one: the words of the shared commands (the core's 7.1). */
function noRun(): string | undefined {
  return useRun.getState().run ? undefined : `There is no run yet. Play the scenario first${keyHint('run.toggle')}`
}

/** How many pieces of work the run on the stage has. */
function workCount(): number {
  return reading()?.work.length ?? 0
}

/** Why there is no other piece of work to go to: no run, a run nothing entered, or a run of one. */
function oneWork(): string | undefined {
  const why = noRun()
  if (why) return why
  const count = workCount()
  if (count === 0) return 'No work entered the factory in this run'
  return count === 1 ? 'This run has one piece of work' : undefined
}

/** Why there is nothing to go back from: no run, one piece of work, or nothing followed and the list on show. */
function nothingInHand(): string | undefined {
  const why = oneWork()
  if (why) return why
  return useObserve.getState().scope === 'one' || caseInHand() !== null ? undefined : 'No piece of work is followed: the list shows all work'
}

function noPick(): string | undefined {
  return noRun() ?? (useObserve.getState().picked ? undefined : `Pick a row of the trace first${keyHint('observe.trace')}`)
}

/** Why the picked row cannot be shown on the diagram: nothing is picked, or what is picked is a piece of work, which no shape stands for. */
function noShape(): string | undefined {
  const why = noPick()
  if (why) return why
  return pickedRow()?.station ? undefined : 'The picked row has no shape of its own. Pick a row of a trace'
}

/**
 * Why "Fix it" cannot run: there is no run to read, or nothing that is worth a look in it brings a fix (11.4).
 * `fixOf` remembers what it found for a document, so this can be asked as often as a control is drawn.
 */
function noFix(): string | undefined {
  return noRun() ?? (findings().some((finding) => actions.fixOf(finding) !== null) ? undefined : 'Nothing here offers a fix')
}

/**
 * Why the load cannot be read: the scenario in hand sends its lead and nothing else; or it is a tour (2.3), which
 * sends nothing at all, and "one piece of work" would not be so of it. The tab's "Reading" says the same of each.
 */
function noLoad(): string | undefined {
  const scenario = openScenario()
  if (hasLoad(scenario)) return undefined
  return isTour(scenario) ? 'This scenario is a tour: nothing travels, so it has no load' : 'This scenario sends one piece of work: it has no load'
}

/** The part that is read: the store's, and the lead for a scenario that has no load whatever the store says. */
function partRead(): RunPart {
  const { part } = useRun.getState()
  return part === 'load' && !hasLoad(openScenario()) ? 'lead' : part
}

/** The shape of the run that the first shape selected on the stage stands for; null when none is selected, or it takes no part. */
function selectedShape(): { id: StationId; name: string } | null {
  const nodeId = useUI.getState().selection.nodeIds[0]
  const read = reading()
  if (nodeId === undefined || !read) return null
  // A run of the open diagram alone (the core's I7) names its shapes from that diagram down.
  const scope = useRun.getState().alone ? '' : stageScope()
  const station = read.graph.stations.get(scope === '' ? nodeId : `${scope}/${nodeId}`)
  return station ? { id: station.id, name: station.label.trim() || 'the selected shape' } : null
}

/** Why no row can be picked at the selected shape: no run, no shape selected, or a shape no work can come to. */
function noSelectedShape(): string | undefined {
  const why = noRun()
  if (why) return why
  if (useUI.getState().selection.nodeIds.length === 0) return 'Select a shape on the stage first'
  return selectedShape() ? undefined : 'The selected shape takes no part in this run'
}

/** `enabled` and the reason in words, from one question. */
function unless(why: () => string | undefined): Pick<ViewCommandDef, 'enabled'> & { meta: { unavailable: () => string | undefined } } {
  return { enabled: () => why() === undefined, meta: { unavailable: why } }
}

/* --------------------------------------------------- a row picked from the stage */

/** The first row of a piece of work's trace at a shape, in order of time; null when it never came there. */
function firstRowAt(caseId: number, station: StationId): TraceRow | null {
  const trace = traceOfCase(caseId)
  if (!trace) return null
  let first: TraceRow | null = null
  for (const row of trace.rows.values()) {
    if (row.station !== station) continue
    if (!first || row.start < first.start) first = row
  }
  return first
}

/**
 * Picks the first row at the shape selected on the stage (12.3: what `pick` of the view tool does in Observe,
 * once it has selected the shape): in the trace of the piece of work in hand, else in the first piece of work of
 * the list, in the list's order, that came there, whose trace is opened. Says so when none did.
 */
function pickAtSelected(): void {
  const shape = selectedShape()
  const read = reading()
  if (!shape || !read) return
  const inHand = caseInHand()
  let among: number[]
  if (inHand !== null) {
    among = [inHand]
  } else {
    // Only a piece of work that left something at the shape can have a row there: the others' traces stay unread.
    const came = new Set<number>()
    for (const span of read.run.spans) if (span.at === shape.id) came.add(span.case)
    among = listedWork()
      .filter((work) => came.has(work.case))
      .slice(0, PICK_AMONG)
      .map((work) => work.case)
  }
  for (const caseId of among) {
    const row = firstRowAt(caseId, shape.id)
    if (!row) continue
    // Its trace is what is listed, so that the row is one of the rows: in the list a pick is of a piece of work.
    if (useObserve.getState().scope !== 'one' || caseInHand() !== caseId) actions.openTrace(caseId)
    actions.pick({ case: caseId, row: row.id })
    return
  }
  const name = inHand === null ? undefined : read.reader.cases().find((work) => work.case === inHand)?.name
  toast(name ? `${name} has no row at ${shape.name}.` : `No piece of work in the list has a row at ${shape.name}.`, 'info')
}

/* ------------------------------------------------------------------ the commands */

/** What the command of each reading is called: the one piece of work the scenario follows, or all the work it sends. */
const PART_TITLES: Record<RunPart, string> = { lead: 'Show one piece of work', load: 'Show all the work' }

function partCommand(part: RunPart): ViewCommandDef {
  return {
    id: `observe.part.${part}`,
    title: PART_TITLES[part],
    keywords: part === 'lead' ? 'reading run one single piece of work first told' : 'reading run all work everything stream whole',
    run: () => useRun.getState().setPart(part),
    checked: () => partRead() === part,
    ...(part === 'load' ? unless(noLoad) : {}),
  }
}

function orderCommand(order: WorkOrder): ViewCommandDef {
  return {
    id: `observe.order.${order}`,
    title: `List: ${orderWords(order)}`,
    keywords: 'sort order all work pieces trace',
    run: () => actions.setOrder(order),
    checked: () => useObserve.getState().order === order,
  }
}

/** Why “Stop highlighting” has nothing to do; undefined while something is highlighted. */
function nothingHighlighted(): string | undefined {
  return useObserve.getState().look === 'all' ? NOTHING_HIGHLIGHTED : undefined
}

function lookCommand(look: Look): ViewCommandDef {
  return {
    id: `observe.look.${look}`,
    title: lookTitle(look),
    keywords: 'lens filter reading show only trace run',
    run: () => actions.setLook(look),
    // A look that is on is a state, ticked while in force. The way back is a thing one does:
    // no tick, and greyed with its reason while nothing is highlighted.
    ...(look === 'all' ? { enabled: () => nothingHighlighted() === undefined } : { checked: () => useObserve.getState().look === look }),
    // What the command does to the list under the drawing: a look narrows it, the way back shows all of it again.
    meta: look === 'all' ? { hint: LOOK_SHOWS_ALL, unavailable: nothingHighlighted } : { hint: LOOK_NARROWS },
  }
}

/**
 * Why the bars cannot show cost: the run on the stage is a recorded one whose trace carries none (docs/traces.md).
 * The bars then show time, and nothing says "$0".
 */
function noCost(): string | undefined {
  return costUnknown(useRun.getState().run) ? COST_NOT_KNOWN : undefined
}

function barsCommand(bars: BarsShow): ViewCommandDef {
  return {
    id: `observe.bars.${bars}`,
    title: `Bars show ${bars}`,
    keywords: 'trace waterfall length axis duration money spend',
    run: () => actions.setBars(bars),
    checked: () => useObserve.getState().bars === bars,
    ...(bars === 'cost' ? unless(noCost) : {}),
  }
}

/** The title of `observe.captions`, and the words of its switch in Observe's tab (./panel/RunSection.tsx). */
export const CAPTIONS_TITLE = 'Show captions of what happens'

/** The table of 11.8, row by row and in its order. */
function tableCommands(): ViewCommandDef[] {
  return [
    {
      id: 'observe.trace',
      title: 'Go to the list of work',
      keys: ['Shift+Q'],
      keywords: 'trace dock waterfall timeline keyboard focus list pick',
      run: () => actions.goToTrace(),
      meta: { hint: 'Again: back to the stage' },
    },
    {
      id: 'observe.problem.next',
      title: 'Next problem',
      keys: ['Shift+Y'],
      keywords: 'failed failure error wrong forward after went trace needs a look',
      repeat: true,
      run: () => actions.stepProblem(1),
      ...unless(noRun),
    },
    {
      id: 'observe.problem.previous',
      title: 'Previous problem',
      // No chord: Shift+6 adds one of what a view makes (2.6), and Observe makes nothing in this version.
      keywords: 'failed failure error wrong back before went trace',
      run: () => actions.stepProblem(-1),
      ...unless(noRun),
    },
    {
      id: 'observe.work.previous',
      title: 'Previous piece of work',
      keys: ['Shift+8'],
      keywords: 'case item request follow back before trace',
      repeat: true,
      run: () => actions.stepWork(-1),
      ...unless(oneWork),
    },
    {
      id: 'observe.work.next',
      title: 'Next piece of work',
      keys: ['Shift+9'],
      keywords: 'case item request follow forward after trace',
      repeat: true,
      run: () => actions.stepWork(1),
      ...unless(oneWork),
    },
    {
      id: 'observe.fix',
      title: 'Fix it: the first fix offered',
      keys: ['Shift+Z'],
      keywords: 'apply repair mend finding worth a look problem way on',
      run: () => actions.fixFinding(),
      ...unless(noFix),
    },
    {
      id: 'observe.allWork',
      title: 'Show all work again',
      keywords: 'list back stop following every piece trace',
      run: () => actions.allWork(),
      ...unless(nothingInHand),
    },
    {
      id: 'observe.show',
      title: 'Show on the diagram',
      keywords: 'frame find reveal locate shape row open inner layer',
      run: () => actions.showOnDiagram(),
      ...unless(noShape),
    },
    {
      id: 'observe.properties',
      title: 'Show the shape’s properties',
      // "shape's" as a keyboard types it: the palette looks for each typed word, and the title has the other apostrophe.
      keywords: "design inspector select run properties row shape's",
      run: () => actions.showProperties(),
      ...unless(noShape),
    },
    ...PARTS.map(partCommand),
    ...WORK_ORDERS.map(orderCommand),
    {
      id: 'observe.fold',
      title: 'Fold repeated calls',
      keywords: 'collapse group same shape calls rows trace',
      run: () => actions.toggleFold(),
      checked: () => useObserve.getState().fold,
    },
    {
      id: 'observe.captions',
      title: CAPTIONS_TITLE,
      keywords: 'caption words narrate subtitle sentence under the stage',
      run: () => actions.toggleCaptions(),
      checked: () => useObserve.getState().captions,
    },
    {
      id: 'observe.copy',
      title: 'Copy the trace as text',
      keywords: 'clipboard export rows findings sentence paste',
      run: () => actions.copyTrace(),
      ...unless(noRun),
    },
  ]
}

/**
 * What the view had before the table of 11.8 and keeps: the looks, the bars by cost and the zoom, each with its
 * id, its title and what it does, in the palette and the menu. None has a chord: Shift+Y is the next problem's
 * and Shift+Z the fix's, as in every view (2.6). Last, the row picked from outside (12.3).
 */
function keptCommands(): ViewCommandDef[] {
  return [
    {
      id: 'observe.look.next',
      title: HIGHLIGHT_NEXT,
      keywords: 'lens filter reading cycle memory context people record everything',
      run: () => actions.nextLook(),
      meta: { hint: () => `Now: ${lookName(useObserve.getState().look).toLowerCase()}` },
    },
    ...LOOK_ORDER.map(lookCommand),
    {
      id: 'observe.bars.next',
      title: 'Bars show time or cost',
      keywords: 'trace waterfall length axis duration money spend cycle',
      run: () => actions.nextBars(),
      enabled: () => noCost() === undefined,
      meta: { hint: () => `Now: ${useObserve.getState().bars}`, unavailable: noCost },
    },
    ...BARS_ORDER.map(barsCommand),
    {
      id: 'observe.zoomRow',
      title: 'Zoom the bars to the picked row',
      keywords: 'trace waterfall magnify fill width',
      run: () => zoomRow(),
      enabled: () => noPick() === undefined,
      meta: { hint: 'Again: back to what it was', unavailable: noPick },
    },
    {
      id: 'observe.zoomFit',
      title: 'Fit the bars',
      keywords: 'trace waterfall zoom everything whole width reset',
      run: () => zoomFit(),
      ...unless(noRun),
    },
    {
      id: 'observe.pick.selected',
      title: 'Pick the first row at the selected shape',
      keywords: 'trace row visit find shape selection stage where happened there',
      run: () => pickAtSelected(),
      ...unless(noSelectedShape),
    },
  ]
}

/** Every command of the Observe view, in the order of the Factory menu's Observe submenu. */
export function observeCommands(): ViewCommandDef[] {
  return [...tableCommands(), ...keptCommands()]
}
