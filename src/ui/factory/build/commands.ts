import type { ViewCommandDef } from '../../../commands/defs/factory'
import { factoryGraph } from '../../../factory'
import { canBeMarked, stationOf } from '../../../factory/advice'
import type { Finding } from '../../../factory/advice'
import { ownKeys, usualOf } from '../../../factory/build'
import { MARK_ALL_HINT, MARK_ALL_ID, MARK_ALL_TITLE, NONE_CAN_BE_LEFT } from '../../../factory/words/allIntended'
import type { Station } from '../../../factory/engine/types'
import { resolveEdgeFactory, resolveNodeFactory } from '../../../model/factory'
import type { Doer, ID, LinkRole } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { inOneStep } from '../../../store/oneStep'
import { useUI } from '../../../store/uiStore'
import {
  backToUsual,
  copyFactoryText,
  editRunFields,
  fixOpenFinding,
  leaveOut,
  markAllIntended,
  markIntended,
  nextRoleOfSelection,
  setDoer,
  setRole,
  setStatus,
  showFindings,
} from './actions'
import { OPENS_DOCK } from '../shellWords'
import { USUAL_TITLE } from './buildWords'
import { stepFinding, steppedFindings } from './goTo'
import { allToUsual, ownOf } from './panel/connectorRows'
import { findings, useBuild } from './store'

/**
 * The Build view's own commands (docs/design/ai-factory-spec.md, 8.8), in the order of its table, which is the
 * order of the Factory menu's "Build" submenu. Their chords are the grammar's (2.6): Shift+Q edits what is here,
 * Shift+Y goes to the next thing that needs a look, Shift+8 and Shift+9 walk the list back and forth, Shift+Z
 * does what is offered here. What the shapes show is the lens, which is every view's: Build has no colouring of
 * its own any more.
 *
 * Beside the table's, and working (they sit on no chord): `build.status.*`, which mark a shape as built, planned
 * or someone else's. A scenario is made from the selection with the shared `scenario.fromHere`
 * (Shift+7 in every view, 2.6): Build has no command of its own for it.
 *
 * Every command is one call into the view's actions (./actions, ./goTo, ./store): what is here is only when a
 * command can run, why it cannot, and whether it is on. `registerViewCommands` gates them all to Build. One
 * command makes two calls in one undo step: "Put the usual numbers back" hands its connectors to the panel's
 * `allToUsual`, so that the command and the panel's "Put the usual numbers back for everything here" do the same.
 */

/* ------------------------------------------------------------- what is selected */

/** The selected shapes and connectors that are in the diagram on the stage. */
function selected(): { nodes: ID[]; edges: ID[] } {
  const { doc } = useDoc.getState()
  const { selection } = useUI.getState()
  return {
    nodes: selection.nodeIds.filter((id) => Object.hasOwn(doc.nodes, id)),
    edges: selection.edgeIds.filter((id) => Object.hasOwn(doc.edges, id)),
  }
}

/** A shape of the diagram on the stage as a run has it. */
function stationAt(id: ID): Station | undefined {
  const { doc } = useDoc.getState()
  return stationOf(factoryGraph(), { node: id, diagram: doc.openDiagramId ?? undefined })
}

/** The selected shapes that do work in a run: not the ones that start it, hold it or take no part. */
function selectedWorkers(): ID[] {
  return selected().nodes.filter((id) => stationAt(id)?.role === 'work')
}

/**
 * The selected shapes "Leave it out of runs" has something to do for: the ones that take part in a run, and the
 * ones a person left out, which can take part again. A text, a note or a zone takes no part by what it is:
 * leaving it out changes nothing, and nothing stored keeps it out.
 */
function selectedParts(): { taking: ID[]; left: ID[] } {
  const { doc } = useDoc.getState()
  const taking: ID[] = []
  const left: ID[] = []
  for (const id of selected().nodes) {
    const station = stationAt(id)
    if (!station) continue
    if (station.role !== 'none') taking.push(id)
    else if (doc.nodes[id].factory?.role === 'none' && usualOf(doc, doc.nodes[id]).role !== 'none') left.push(id)
  }
  return { taking, left }
}

function roleOf(edgeId: ID): LinkRole {
  const { doc } = useDoc.getState()
  return resolveEdgeFactory(doc, doc.edges[edgeId]).role
}

/** What "About it" says of a shape under "Status": built, planned, borrowed, or nothing. */
function statusOf(nodeId: ID): string {
  const { doc } = useDoc.getState()
  return resolveNodeFactory(doc, doc.nodes[nodeId]).facts.status ?? ''
}

function every<T>(list: readonly T[], test: (item: T) => boolean): boolean {
  return list.length > 0 && list.every(test)
}

/* ------------------------------------------------------- why a command cannot run */

const SELECT_CONNECTOR = 'Select a connector first'
const SELECT_SHAPE = 'Select a shape first'
const SELECT_WORKER = 'Select a shape that does work first'
const NOTHING_TO_FIX = 'Nothing to fix'

function noConnector(): string | undefined {
  return selected().edges.length > 0 ? undefined : SELECT_CONNECTOR
}

/** The next role also works with nothing selected, on the connector that was made last. */
function noConnectorAtAll(): string | undefined {
  if (selected().edges.length > 0) return undefined
  const { lastEdge } = useBuild.getState()
  return lastEdge !== null && Object.hasOwn(useDoc.getState().doc.edges, lastEdge) ? undefined : SELECT_CONNECTOR
}

function noShape(): string | undefined {
  return selected().nodes.length > 0 ? undefined : SELECT_SHAPE
}

/** Why “Remove the built or planned mark” has nothing to do: no shape is selected, or none that is has a mark. */
function noMark(): string | undefined {
  const { nodes } = selected()
  if (nodes.some((node) => statusOf(node) !== '')) return undefined
  return noShape() ?? (nodes.length === 1 ? 'This shape has no mark' : 'These shapes have no mark')
}

/** "Leave it out of runs" needs a shape that takes part, or one that was left out and can take part again. */
function noPart(): string | undefined {
  if (selected().nodes.length === 0) return SELECT_SHAPE
  const { taking, left } = selectedParts()
  return taking.length + left.length > 0 ? undefined : 'Select a shape that can take part in a run first'
}

function noWorker(): string | undefined {
  return selectedWorkers().length > 0 ? undefined : SELECT_WORKER
}

function nothingOfItsOwn(): string | undefined {
  const { doc } = useDoc.getState()
  const { nodes, edges } = selected()
  if (nodes.length === 0 && edges.length === 0) return 'Select a shape or a connector first'
  // A connector's own as the panel counts it: a share that only scales its siblings' weights is not the person's.
  const own = nodes.some((id) => ownKeys(doc.nodes[id]).length > 0) || edges.some((id) => ownOf(doc, doc.edges[id]).length > 0)
  return own ? undefined : 'Everything selected has its usual numbers'
}

/** The list is walked in its order, ideas only while they are shown. */
function nothingToFix(): string | undefined {
  return steppedFindings().length > 0 ? undefined : NOTHING_TO_FIX
}

function openFinding(): Finding | undefined {
  const { openFinding: id } = useBuild.getState()
  return id === null ? undefined : findings().find((finding) => finding.id === id)
}

/** The first fix of the open finding is applied; with none open the first finding is gone to. */
function nothingToApply(): string | undefined {
  const open = openFinding()
  if (!open) return nothingToFix()
  return open.fixes.length > 0 ? undefined : 'This one has no fix of its own: change the drawing by hand'
}

/** "That is intended" is written on a shape: only a finding that has one to write it on can be left as it is. */
function cannotBeIntended(): string | undefined {
  const open = openFinding()
  const can = open !== undefined && open.intendedAt !== null && canBeMarked(open)
  return can ? undefined : 'Go to something that can be left as it is first'
}

/** One press marks every finding that the list shows and that can be left as it is: there while it shows one. */
function nothingToMark(): string | undefined {
  const shown = steppedFindings()
  if (shown.some(canBeMarked)) return undefined
  return shown.length > 0 ? NONE_CAN_BE_LEFT : NOTHING_TO_FIX
}

/** The factory as text says something once a shape is drawn: on the stage, or outside the diagram that is open. */
function nothingDrawn(): string | undefined {
  const { doc } = useDoc.getState()
  // The diagram inside a shape is open: that shape, at least, is drawn.
  if (doc.openDiagramId) return undefined
  for (const _id in doc.nodes) return undefined
  return 'Draw a shape first'
}

/* ---------------------------------------------------------------- the commands */

const ROLES: ReadonlyArray<{ role: LinkRole; what: string; hint: string }> = [
  { role: 'flow', what: 'a hand-off', hint: 'The work travels on along it' },
  { role: 'call', what: 'a call', hint: 'Something is asked along it and the answer comes back: the work stays where it is' },
  { role: 'uses', what: 'a use', hint: 'While it works, the shape at its start holds one of the shape at its end' },
  { role: 'link', what: 'a relation', hint: 'Nothing travels along it' },
]

const DOERS: ReadonlyArray<{ by: Doer; what: string }> = [
  { by: 'agent', what: 'an agent' },
  { by: 'code', what: 'code' },
  { by: 'person', what: 'a person' },
]

/** The title of `build.by.<doer>`, and the tooltip of that doer's picture on the bar (./quick/ShapeQuick.tsx). */
export function doerTitle(by: Doer): string {
  return `Set who does the work here: ${DOERS.find((doer) => doer.by === by)?.what ?? by}`
}

type Status = 'built' | 'planned' | 'borrowed'

const STATUSES: ReadonlyArray<{ id: string; status: Status | null; title: string }> = [
  { id: 'built', status: 'built', title: 'Mark as built' },
  { id: 'planned', status: 'planned', title: 'Mark as planned' },
  { id: 'borrowed', status: 'borrowed', title: 'Mark as someone else’s' },
  { id: 'none', status: null, title: 'Remove the built or planned mark' },
]

export function buildCommands(): ViewCommandDef[] {
  return [
    {
      id: 'build.edit',
      title: 'Edit what it does in a run',
      keys: ['Shift+Q'],
      keywords: 'run properties numbers in a run design tab panel field done by at once takes ends as factory office hours',
      run: () => editRunFields(),
      meta: { hint: 'The keyboard goes to the first row of “In a run”; with nothing selected, of “Factory”' },
    },
    {
      id: 'build.finding.next',
      title: 'Go to the next thing to fix',
      // Two chords, one meaning each in every view (2.6): the next thing that needs a look, and the next of the list.
      keys: ['Shift+Y', 'Shift+9'],
      keywords: 'finding problem advice issue warning what to fix step walk list',
      run: () => stepFinding(1),
      enabled: () => nothingToFix() === undefined,
      meta: { hint: 'Selects it, frames it and says what is wrong', unavailable: nothingToFix },
    },
    {
      id: 'build.finding.previous',
      title: 'Go to the previous thing to fix',
      keys: ['Shift+8'],
      keywords: 'finding problem advice issue warning what to fix step walk list back',
      run: () => stepFinding(-1),
      enabled: () => nothingToFix() === undefined,
      meta: { unavailable: nothingToFix },
    },
    {
      id: 'build.fix',
      title: 'Fix it: the first fix offered',
      keys: ['Shift+Z'],
      keywords: 'apply repair finding problem advice what to fix',
      run: () => fixOpenFinding(),
      enabled: () => nothingToApply() === undefined,
      meta: { hint: 'With nothing open yet: goes to the first thing to fix, and waits for a second press', unavailable: nothingToApply },
    },
    {
      id: 'build.intended',
      title: 'Mark this finding as intended',
      keywords: 'deliberate on purpose leave as it is ignore dismiss finding advice',
      run: () => {
        const finding = openFinding()
        if (finding) markIntended(finding)
      },
      enabled: () => cannotBeIntended() === undefined,
      meta: { hint: 'Written on the shape: the list stops saying it', unavailable: cannotBeIntended },
    },
    {
      id: MARK_ALL_ID,
      title: MARK_ALL_TITLE,
      keywords: 'every whole list at once together deliberate on purpose leave as they are quiet',
      run: () => markAllIntended(),
      enabled: () => nothingToMark() === undefined,
      meta: { hint: MARK_ALL_HINT, unavailable: nothingToMark },
    },
    {
      id: 'build.findings',
      title: 'Show what to fix',
      keywords: 'find findings problems advice issues list dock check the factory',
      run: () => showFindings(),
      meta: { hint: `${OPENS_DOCK}, with the keyboard in the list` },
    },
    {
      id: 'build.role.next',
      title: 'Connector: next kind (hand-off, call, use, relation)',
      keywords: 'role kind what it is cycle switch change this is connector arrow line',
      run: () => nextRoleOfSelection(),
      enabled: () => noConnectorAtAll() === undefined,
      meta: { hint: 'With none selected: the connector made last', unavailable: noConnectorAtAll },
    },
    ...ROLES.map(
      ({ role, what, hint }): ViewCommandDef => ({
        id: `build.role.${role}`,
        title: `Connector: make it ${what}`,
        keywords: 'role kind what it is this is connector arrow line hand-off call uses relation',
        run: () => setRole(selected().edges, role),
        enabled: () => noConnector() === undefined,
        checked: () => every(selected().edges, (id) => roleOf(id) === role),
        meta: { hint, unavailable: noConnector },
      }),
    ),
    ...DOERS.map(
      ({ by }): ViewCommandDef => ({
        id: `build.by.${by}`,
        title: doerTitle(by),
        keywords: 'who does the work doer worker agent code person human automated',
        run: () => setDoer(selectedWorkers(), by),
        enabled: () => noWorker() === undefined,
        checked: () => every(selectedWorkers(), (id) => stationAt(id)?.by === by),
        meta: { hint: 'The numbers that were still the usual ones follow', unavailable: noWorker },
      }),
    ),
    {
      id: 'build.usual',
      title: USUAL_TITLE,
      keywords: 'reset default clear own set back restore run properties',
      run: () => {
        const { nodes, edges } = selected()
        // One undo step. The connectors as the panel's "Put the usual numbers back for everything here" has them: a weight
        // goes back among its siblings, and a share that only scales the group's weights is kept.
        inOneStep(() => {
          if (nodes.length > 0) backToUsual(nodes, [])
          if (edges.length > 0) allToUsual(edges)
        })
      },
      enabled: () => nothingOfItsOwn() === undefined,
      meta: { hint: 'Takes away what was set about a run; what is said under “About it” stays', unavailable: nothingOfItsOwn },
    },
    {
      id: 'build.leaveOut',
      title: 'Leave it out of runs',
      keywords: 'takes no part exclude ignore skip let it take part again include',
      run: () => {
        // The ones that take part are left out; when none does, the ones that were left out take part again.
        const { taking, left } = selectedParts()
        if (taking.length > 0) leaveOut(taking, true)
        else if (left.length > 0) leaveOut(left, false)
      },
      enabled: () => noPart() === undefined,
      checked: () => every(selected().nodes, (id) => stationAt(id)?.role === 'none'),
      meta: { hint: 'Again: let it take part', sheetTitle: 'Leave it out of runs, or let it take part', unavailable: noPart },
    },
    ...STATUSES.map(
      ({ id, status, title }): ViewCommandDef => ({
        id: `build.status.${id}`,
        title,
        keywords: 'status about it built planned borrowed someone else real exists yet',
        run: () => setStatus(selected().nodes, status),
        enabled: () => (status === null ? noMark() : noShape()) === undefined,
        // A mark is a state, ticked while every selected shape has it. Taking the mark off is a thing one does:
        // no tick, and greyed with its reason while there is no mark to take off.
        ...(status === null ? {} : { checked: () => every(selected().nodes, (node) => statusOf(node) === status) }),
        meta: { hint: 'Said about the shape, not used in a run', unavailable: status === null ? noMark : noShape },
      }),
    ),
    {
      id: 'build.hours',
      title: 'Set the office hours',
      keywords: 'working hours day weekends when people work factory',
      run: () => editRunFields('office'),
      meta: { hint: 'Clears the selection and goes to “Office hours”' },
    },
    {
      id: 'build.kinds',
      title: 'Edit the kinds of work',
      keywords: 'work kind request task pull request add a kind colour glyph factory',
      run: () => editRunFields('kinds'),
      meta: { hint: 'Clears the selection and goes to “Kinds of work”' },
    },
    {
      id: 'build.copy',
      title: 'Copy the factory as text',
      keywords: 'clipboard describe export share paste parts connectors what is left to fix scenarios document mail',
      run: () => void copyFactoryText(),
      enabled: () => nothingDrawn() === undefined,
      meta: { hint: 'What it runs as, its parts and connectors, and what is left to fix, to the clipboard', unavailable: nothingDrawn },
    },
  ]
}
