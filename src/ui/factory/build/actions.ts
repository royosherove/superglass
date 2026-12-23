import { describeFactory } from '../../../api/factoryText'
import { keyHint } from '../../../commands/context'
import { graphOfRun, pickScenario, useRun } from '../../../factory'
import { intendedFact, intendedForAll, nodeOf } from '../../../factory/advice'
import type { Finding, Fix, FixGo } from '../../../factory/advice'
import { doerChange, nextRole, relookOthers, roleChange, roleChanges } from '../../../factory/build'
import { markedAllSaid } from '../../../factory/words/allIntended'
import { defaultLinkRole, resolveEdgeFactory, scenariosOf } from '../../../model/factory'
import type { Doer, EdgePatch, ID, LinkRole, NodePatch, NodeRef } from '../../../model/types'
import { openDiagramOf } from '../../../scene/diagramTransition'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { canBeSeen, frameShapes, goToFinding, inView, showDiagram, steppedFindings } from './goTo'
import { findings, useBuild } from './store'

/**
 * What a key, a button or a menu of Build does, once (docs/design/ai-factory-build.md, section 5): the commands,
 * the dock, the panel and the card all call these. Each change to the document is one undo step.
 */

function say(message: string, tone: 'info' | 'success' | 'error' = 'info'): void {
  useUI.getState().toast(message, tone)
}

/** Several changes to the document as one undo step. */
function inOneStep(change: () => void): void {
  const docStore = useDoc.getState()
  if (docStore.inGesture()) {
    change()
    return
  }
  docStore.begin()
  try {
    change()
  } finally {
    useDoc.getState().commit()
  }
}

/* --------------------------------------------------------------------------- fixes */

/** A fix that is a place to go: a step of a scenario in Story, or the diagram inside a shape. */
async function goWhere(go: FixGo): Promise<void> {
  if ('story' in go) {
    const { scenario: scenarioId, step } = go.story
    pickScenario(scenarioId)
    useUI.getState().setFactoryView('story')
    if (step === undefined) return
    // In a told scenario the beats are its steps.
    const index = scenariosOf(useDoc.getState().doc).find((one) => one.id === scenarioId)?.steps.findIndex((one) => one.id === step) ?? -1
    if (index >= 0) useRun.getState().seekBeat(index)
    return
  }
  if (await showDiagram(go.inside.diagram ?? null)) await openDiagramOf(go.inside.node, { create: false })
}

/** The change of a fix, with its finding's diagram on the stage: one undo step, what it made selected, said, and the finding closed. */
function change(finding: Finding, fix: Fix): void {
  let made: { nodes: ID[]; edges: ID[] } = { nodes: [], edges: [] }
  const before = useDoc.getState().doc
  const drawnLast = useBuild.getState().lastEdge
  try {
    useDoc.getState().apply((draft) => {
      made = fix.apply(draft)
    })
  } catch (error) {
    sayFailed(error)
    return
  }
  const { doc } = useDoc.getState()
  // "The connector made last" (what `build.role.next` changes with none selected) is one the person made: a
  // fix leaves it the one it was.
  if (useBuild.getState().lastEdge !== drawnLast) useBuild.setState({ lastEdge: drawnLast !== null && doc.edges[drawnLast] ? drawnLast : null })
  const nodes = made.nodes.filter((id) => doc.nodes[id])
  const edges = made.edges.filter((id) => doc.edges[id])
  // A fix that changed nothing and has nothing to show did nothing: it is not said to have.
  if (doc === before && nodes.length === 0 && edges.length === 0) return
  // The shapes it made; when it made none, its connectors. Not both: the quick controls of the floating
  // toolbar are offered for shapes alone, and a new Reviewer is tuned straight after it arrives. And nothing
  // on a layer the person hid: the fix works there, and what nobody can see is not selected.
  const nodeIds = nodes.filter((id) => canBeSeen(doc, { node: id }))
  const edgeIds = edges.filter((id) => canBeSeen(doc, { edge: id }))
  if (nodeIds.length > 0) useUI.getState().select({ nodeIds })
  else if (edgeIds.length > 0) useUI.getState().select({ edgeIds })
  // A shape that arrived off the stage is brought into view, together with what the finding was about.
  if (nodeIds.some((id) => !inView(doc, id))) frameShapes([...finding.involves.nodes.filter((id) => doc.nodes[id] && canBeSeen(doc, { node: id })), ...nodeIds])
  if (fix.say) say(fix.say)
  const build = useBuild.getState()
  if (build.openFinding === finding.id) build.setOpenFinding(null)
}

/** A fix that fails changes nothing (the document store takes all of a change or none of it): said to the person, and why to the console. */
function sayFailed(error: unknown): void {
  console.error('A fix of the Build view failed', error)
  say('That fix did not work: nothing was changed.', 'error')
}

/**
 * Applies a fix of a finding. A fix that is a place to go goes there. Any other: the finding's diagram is put
 * on the stage first, the fix changes the drawing in one undo step, the shapes it made are selected (its
 * connectors when it made no shape), what it did is said, and the finding is closed. A fix that is a menu
 * applies its first choice. With the finding's diagram already on the stage all of it is done before this
 * returns.
 */
export function applyFix(finding: Finding, fix: Fix): Promise<void> {
  const chosen = fix.choices?.[0] ?? fix
  if (chosen.go) return goWhere(chosen.go).catch(sayFailed)
  const diagram = 'scenario' in finding.at ? undefined : (finding.at.diagram ?? null)
  if (diagram === undefined || diagram === (useDoc.getState().doc.openDiagramId ?? null)) {
    change(finding, chosen)
    return Promise.resolve()
  }
  return showDiagram(diagram).then((there) => {
    if (there) change(finding, chosen)
    else say('Its diagram could not be opened, so nothing was changed.', 'error')
  }, sayFailed)
}

/** "Fix it" (`build.fix`): the first fix of the open finding; with none open, opens the first finding and waits for a second press. */
export function fixOpenFinding(): void {
  const { openFinding } = useBuild.getState()
  const open = openFinding === null ? undefined : findings().find((one) => one.id === openFinding)
  if (!open) {
    const first = steppedFindings()[0]
    if (first) void goToFinding(first.id)
    return
  }
  const fix = open.fixes[0]
  if (fix) void applyFix(open, fix)
}

/** "That is intended": the fix of the finding with `id: 'intended'`. Nothing for a finding that cannot be. */
export function markIntended(finding: Finding): void {
  const fix = finding.fixes.find((one) => one.id === 'intended')
  if (fix) void applyFix(finding, fix)
}

/** Takes the mark "intended" for one rule off a shape, whichever diagram it is in, so that the list says it again. */
export function unmarkIntended(ref: NodeRef, code: string): void {
  const fact = intendedFact(code)
  useDoc.getState().apply((draft) => {
    const node = nodeOf(draft, ref)
    const facts = node?.factory?.facts
    if (!node || !facts || !(fact in facts)) return
    const { [fact]: _gone, ...rest } = facts
    const { facts: _facts, ...others } = node.factory ?? {}
    if (Object.keys(rest).length > 0) node.factory = { ...others, facts: rest }
    else if (Object.keys(others).length > 0) node.factory = others
    else delete node.factory
  })
}

/**
 * "Mark all findings as intended": every row that the list shows and that can be left as it is, in whichever
 * diagram its shape is, in one undo step and all of it or none. No diagram is opened, the camera and the
 * selection stay; the open finding is closed where its row went. Said once: how many rows were marked, how many
 * the list still shows, and the way back. Where nothing can be marked nothing is done or said.
 */
export function markAllIntended(): void {
  const before = useDoc.getState().doc
  // The graph that the list was made from says which shapes a row is marked at; the facts are the written document's.
  const { writes, marked } = intendedForAll(before, graphOfRun(), steppedFindings())
  if (marked === 0) return
  try {
    useDoc.getState().apply((draft) => {
      for (const { at, facts } of writes) {
        const node = nodeOf(draft, at)
        if (node) node.factory = { ...node.factory, facts: { ...facts } }
      }
    })
  } catch (error) {
    sayFailed(error)
    return
  }
  // A change that the document did not take was said by the document: it is not said to have been made.
  if (useDoc.getState().doc === before) return
  const build = useBuild.getState()
  if (build.openFinding !== null && !findings().some((one) => one.id === build.openFinding)) build.setOpenFinding(null)
  say(markedAllSaid(marked, steppedFindings().length, keyHint('edit.undo')))
}

/* ---------------------------------------------------------------------- connectors */

/**
 * Makes connectors a hand-off, a call, a use or a relation, in one undo step. A connector that has that role
 * stored already is left alone, so choosing the role it has again is no step; one that only reads as that role
 * from the drawing has it stored from now on.
 *
 * The other connectors follow in the same step: one that reads otherwise for
 * it and still looks as it was made takes the look of what it is now. A reviewer's connector onward said to be
 * a relation leaves the reviewer handing no work on, so the agent's connector into the reviewer is a call from
 * then on, and is drawn as one; nothing is stored on it. What changes, connector by connector, is one pure
 * function's to say, `roleChanges` of `src/factory/build/connect.ts`, so that the stage's menu in the other
 * views can write the very same.
 */
export function setRole(edgeIds: readonly ID[], role: LinkRole): void {
  const { doc } = useDoc.getState()
  const ids = edgeIds.filter((id) => doc.edges[id] && doc.edges[id].factory?.role !== role)
  if (ids.length === 0) return
  inOneStep(() => {
    for (const [id, patch] of Object.entries(roleChanges(doc, ids, role))) useDoc.getState().updateEdge(id, patch)
  })
}

/**
 * `build.role.next`: the next of hand-off, call, use and relation for the selected connectors (after what the first of
 * them is); with none selected, selects the connector made last and changes it. Nothing is said: the look is
 * the answer.
 */
export function nextRoleOfSelection(): void {
  const ui = useUI.getState()
  const { doc } = useDoc.getState()
  let ids = ui.selection.edgeIds.filter((id) => doc.edges[id])
  if (ids.length === 0) {
    const { lastEdge } = useBuild.getState()
    if (lastEdge === null || !doc.edges[lastEdge]) return
    ui.select({ edgeIds: [lastEdge] })
    ids = [lastEdge]
  }
  setRole(ids, nextRole(resolveEdgeFactory(doc, doc.edges[ids[0]]).role))
}

/* -------------------------------------------------------------------------- shapes */

/** Says who does the work at shapes: the doer, and its usual numbers where the numbers were still the usual ones. One undo step. */
export function setDoer(nodeIds: readonly ID[], by: Doer): void {
  const { doc } = useDoc.getState()
  useDoc.getState().updateNodes(nodeIds, (node): NodePatch => ({ factory: doerChange(doc, doc.nodes[node.id] ?? node, by) }))
}

/** Every key of a bag of run properties but `facts`, each to be removed. */
function allBut(stored: object, keep?: string): Record<string, undefined> {
  const patch: Record<string, undefined> = {}
  for (const key of Object.keys(stored)) if (key !== keep) patch[key] = undefined
  return patch
}

/**
 * Removes everything stored about a run from shapes and connectors, their facts apart: they are what they
 * usually are again. A connector whose role was chosen is read from the drawing again, and takes that role's
 * look when its look was still the chosen role's; the other connectors that read otherwise for it follow, as
 * after `setRole` (`relookOthers` of `src/factory/build/connect.ts`). One undo step.
 */
export function backToUsual(nodeIds: readonly ID[], edgeIds: readonly ID[]): void {
  const { doc } = useDoc.getState()
  inOneStep(() => {
    const docStore = useDoc.getState()
    for (const id of nodeIds) {
      const stored = doc.nodes[id]?.factory
      if (stored) docStore.updateNode(id, { factory: allBut(stored, 'facts') })
    }
    const patches: Record<ID, EdgePatch> = {}
    for (const id of edgeIds) {
      const edge = doc.edges[id]
      const stored = edge?.factory
      if (!edge || !stored) continue
      const patch: EdgePatch = { factory: allBut(stored) }
      if (stored.role !== undefined) {
        const usual = defaultLinkRole(doc, edge)
        const style = usual === stored.role ? undefined : roleChange(doc, edge, usual).style
        if (style) patch.style = style
      }
      docStore.updateEdge(id, patch)
      patches[id] = patch
    }
    for (const [id, patch] of Object.entries(relookOthers(doc, patches))) docStore.updateEdge(id, patch)
  })
}

/** Leaves shapes out of runs, or lets them take part again as what they are. One undo step. */
export function leaveOut(nodeIds: readonly ID[], out: boolean): void {
  useDoc.getState().updateNodes(nodeIds, { factory: { role: out ? 'none' : undefined } })
}

/** Marks shapes as built, planned or someone else's (the fact "status"); null takes the mark off. One undo step. */
export function setStatus(nodeIds: readonly ID[], status: 'built' | 'planned' | 'borrowed' | null): void {
  useDoc.getState().updateNodes(nodeIds, (node): NodePatch => {
    const { status: _was, ...rest } = node.factory?.facts ?? {}
    const facts = status === null ? rest : { ...rest, status }
    return { factory: { facts: Object.keys(facts).length > 0 ? facts : undefined } }
  })
}

/* ------------------------------------------------------------------------- as text */

/**
 * "Copy the factory as text" (docs/design/ai-factory-spec.md, 8.9): what `describeFactory` says of the document,
 * the same words the agent and the command line read, to the clipboard. Said when it is there, and when the
 * browser did not let the page write.
 */
export async function copyFactoryText(): Promise<void> {
  const text = describeFactory(useDoc.getState().doc)
  try {
    await navigator.clipboard.writeText(text)
    say('Copied the factory as text.', 'success')
  } catch {
    say('The factory could not be copied: this browser does not let a page write to the clipboard.', 'error')
  }
}

/* ------------------------------------------------------------------------ keyboard */

const CONTROLS = 'input, select, textarea, button, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'
/** How many frames a place that is still being drawn is waited for: about half a second. */
const FRAMES = 30

/**
 * The first control of a place that Tab would stop at; in a group that is walked with the arrows that is the
 * one in hand (the chosen option), not the first one drawn. When none is a tab stop, the first control.
 */
function firstControl(root: HTMLElement): HTMLElement | null {
  const controls = [...(root.matches(CONTROLS) ? [root] : []), ...root.querySelectorAll<HTMLElement>(CONTROLS)].filter(
    (element) => !element.hasAttribute('disabled') && element.getAttribute('aria-hidden') !== 'true',
  )
  return controls.find((element) => element.getAttribute('tabindex') !== '-1') ?? controls[0] ?? null
}

/** The rows of a section of the panel that is folded: the kit keeps them on the page, hidden. */
const FOLDED = '.k-section__body[hidden]'

/** Unfolds the sections of the panel a control is inside, the innermost first. True when one was folded. */
function unfold(control: HTMLElement): boolean {
  let unfolded = false
  for (let rows = control.closest<HTMLElement>(FOLDED); rows; rows = rows.parentElement?.closest<HTMLElement>(FOLDED) ?? null) {
    const title = rows.closest('.k-section')?.querySelector<HTMLElement>('.k-section__toggle[aria-expanded="false"]')
    if (!title) continue
    title.click()
    unfolded = true
  }
  return unfolded
}

/**
 * Puts the keyboard in the first place one of the selectors finds that can take it, once it is on the screen:
 * what leads there (a tab, a panel, the dock) may have been shown a moment ago, and the section it is in may
 * be folded, which is unfolded first. In its first control; with `itself`, on the place itself when it takes
 * the keyboard (a list that handles its own keys). A place counts only when the keyboard is in it afterwards.
 */
function focusFirst(selectors: readonly string[], itself = false, frames = FRAMES): void {
  if (typeof document === 'undefined') return
  places: for (const selector of selectors) {
    for (const place of document.querySelectorAll<HTMLElement>(selector)) {
      const control = itself && place.hasAttribute('tabindex') ? place : firstControl(place)
      if (!control) continue
      const unfolded = unfold(control)
      control.focus()
      if (document.activeElement === control) return
      // Its section is still unfolding: this is the place, a frame from now.
      if (unfolded) break places
    }
  }
  if (frames > 0 && typeof requestAnimationFrame === 'function') requestAnimationFrame(() => focusFirst(selectors, itself, frames - 1))
}

/** The control that has the keyboard, when it stands in a place the selector finds. */
function keyboardIn(selector: string): HTMLElement | null {
  const control = typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null)
  return control?.closest(selector) ? control : null
}

/**
 * Shift+Q: shows the interface, the Design tab and the properties, and puts the keyboard in the first row of
 * "In a run" for the selection ("Factory" with nothing selected). With a row named, the selection is cleared
 * first and the keyboard lands in "Office hours" or in "Kinds of work".
 *
 * In the distraction-free build (src/ui/modes/buildOnly.ts) the properties are closed and this key brings them
 * alone, so there the same key puts them away: pressed again with the keyboard still in "In a run", it closes
 * them and gives the keyboard back to the stage. The press arrives here from a row that lets a letter through (a
 * connector's first row); a select and a field keep every letter for themselves, as anywhere in the app.
 */
export function editRunFields(row?: 'office' | 'kinds'): void {
  const ui = useUI.getState()
  const place = row ? `[data-build-row="${row}"]` : '[data-build-run]'
  const inRun = row || !ui.buildOnly || !ui.panels.inspector ? null : keyboardIn(`.side ${place}`)
  if (inRun) {
    ui.togglePanel('inspector')
    inRun.blur()
    return
  }
  if (row) ui.clearSelection()
  if (!ui.showUI) ui.setShowUI(true)
  if (ui.sidePanel !== 'design') ui.setSidePanel('design')
  if (!ui.panels.inspector) ui.togglePanel('inspector')
  focusFirst([`.side ${place}`, place])
}

/**
 * Opens Build's dock and puts the keyboard in the list of what to fix (`build.findings`, 8.6). The dock opens
 * as tall as it is: how it starts in a browser that has not chosen is the shell's, from what the view
 * registered (`FactoryViewParts.dock`), and after that it is as the person left it.
 */
export function showFindings(): void {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory') return
  if (ui.factoryView !== 'build') ui.setFactoryView('build')
  if (!ui.showUI) ui.setShowUI(true)
  useUI.getState().setDock({ open: true })
  focusFirst(['[data-build-fixlist]'], true)
}
