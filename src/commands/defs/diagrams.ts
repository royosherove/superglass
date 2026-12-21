import { allNodes, isInsideSubDiagram, similarNodes, subDiagramsOf } from '../../model/diagrams'
import type { SimilarBy } from '../../model/diagrams'
import type { LinkAddress } from '../../model/linkAddress'
import { addressLinkedBy, OPENS_LINKED, opensItsLink } from '../../model/linkedDiagram'
import type { ID, NodeItem, SubDiagram } from '../../model/types'
import { clicksInsideAreAnsweredBy } from '../../scene/clickGoesInside'
import { closeToRoot } from '../../scene/diagramTransition'
import { addressesAreAskedBy, linksAreFollowedBy } from '../../scene/linkFollower'
import { useDoc } from '../../store/docStore'
import { selectedNodes } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { openLinkOf } from '../../ui/docTabs/linked'
import { openPlaceHere, whyNoPlaceHere, whyNoPlaceOf } from '../../ui/docTabs/placeTabs'
import { insideByClick, openInTabOf } from '../../ui/docTabs/tabByClick'
import { isChecking } from '../../ui/linked/asking'
import { checkByPress, takePrevious, takeUpdate } from '../../ui/linked/check'
import { askToForget } from '../../ui/linked/forget'
import { goInsideByPress } from '../../ui/linked/goInside'
import { goKept } from '../../ui/linked/kept'
import { openKeptList } from '../../ui/linked/keptCopies'
import { copyInFront, inPlace, useMetCopies } from '../../ui/linked/opened'
import { pressIsFor } from '../../ui/linked/rowPress'
import { switchYes, yesStands } from '../../ui/linked/standingYes'
import type { MetCopy } from '../../ui/linked/opened'
import { COPY_COMMANDS, previousHint } from '../../ui/linked/words'
import { NAME_ROOM_ALONE, shortName } from '../../ui/phases/words'
import { currentDoc, keyHint, onlySelectedNode, toast } from '../context'
import type { CommandDef } from '../meta'
import { shortcutLabel } from '../registry'
import { collapseDiagram } from './tools'

/**
 * Exploding a shape into a diagram of its own (ARCHITECTURE.md section 4.10): opening and closing the diagram
 * inside a shape, giving a shape one, taking it away, and handing one diagram to every shape like it.
 *
 * Getting in and out always goes through scene/diagramTransition.ts, which runs the animation.
 */

// The tabs follow the link of a Diagram shape. Going into a diagram is told so here, as the commands load with
// the app: it cannot name the tabs itself (scene/linkFollower.ts says why). A link that is an address of the
// web opens the copy the workspace keeps of it, or is asked about first: who sees to that is said in the same way.
linksAreFollowedBy(openLinkOf)
addressesAreAskedBy((address, shape) => void goKept(address, false, shape))
// The tabs answer a click that goes inside a shape too, on its chip and on the row of its menu: with the key
// held the diagram inside gets its tab (scene/clickGoesInside.ts says why neither can name the tabs).
clicksInsideAreAnsweredBy(insideByClick)

function plural(count: number, one: string): string {
  return `${count} ${count === 1 ? one : `${one}s`}`
}

function named(diagram: Pick<SubDiagram, 'name'>): string {
  return `“${shortName(diagram.name.trim(), NAME_ROOM_ALONE) || 'Diagram'}”`
}

/** The diagram a shape explodes into, when it has one that exists. */
function diagramOf(node: NodeItem | null | undefined): SubDiagram | undefined {
  return node?.explodesTo ? subDiagramsOf(currentDoc())[node.explodesTo] : undefined
}

/** True while a shape is exploding or a diagram is collapsing: the stage is between two diagrams. */
function inTransition(): boolean {
  return useUI.getState().diagramTransition !== null
}

function undoHint(): string {
  const undo = shortcutLabel('edit.undo')
  return undo ? `Press ${undo} to undo.` : 'Undo brings it back.'
}

async function open(): Promise<void> {
  const node = onlySelectedNode()
  if (node) await goInsideByPress(node.id, { create: true })
}

/**
 * Why "Open the diagram inside in a new tab" cannot run: of the one selected shape, else of the diagram that is
 * open. Undefined where it can.
 */
function whyNoTab(): string | undefined {
  const node = onlySelectedNode()
  return node ? whyNoPlaceOf(node.id) : whyNoPlaceHere()
}

/**
 * Gives the diagram inside the one selected shape a tab on the strip of open diagrams and goes inside, as a
 * press on the shape does; with no one shape selected, gives the diagram that is open its tab.
 */
async function openInTab(): Promise<void> {
  const node = onlySelectedNode()
  if (!node) openPlaceHere()
  else await openInTabOf(node.id)
}

/**
 * The web address that the commands about a kept copy speak of: the one the selected Diagram shape links to,
 * else the address of the kept copy that stands in front.
 */
function copyAddress(): LinkAddress | undefined {
  return addressLinkedBy(onlySelectedNode() ?? undefined) ?? copyInFront()
}

/** Whether the app checks that address by itself when the person goes inside its shape: they said yes to it in this browser. */
function checksItself(): boolean {
  const asked = copyAddress()
  return asked !== undefined && yesStands(asked.address)
}

/** What the page has met of the copy that the workspace keeps of that address. */
function copyMet(): MetCopy | undefined {
  const asked = copyAddress()
  return asked && useMetCopies.getState().met[asked.address]
}

/**
 * Runs what a person pressed about a kept copy, with the address it speaks of. A row of the shape's menu names
 * the host it was worded for: its press runs nothing where the command speaks of another address by now.
 */
function aboutCopy(run: (asked: LinkAddress) => void | Promise<void>): () => void {
  return () => {
    const asked = copyAddress()
    if (asked && pressIsFor(asked.address)) void run(asked)
  }
}

const NEEDS_ADDRESS = 'Select a Diagram shape with a web address first'

function create(): void {
  const node = onlySelectedNode()
  if (!node || diagramOf(node)) return
  const id = useDoc.getState().createSubDiagram(node.id)
  const diagram = id ? subDiagramsOf(currentDoc())[id] : undefined
  if (diagram) toast(`Added an empty diagram, ${named(diagram)}. Open it${keyHint('diagram.open')} to draw in it.`, 'success')
}

/** The selected shapes that have a diagram inside. */
function selectedWithDiagram(): NodeItem[] {
  return selectedNodes().filter((node) => !!diagramOf(node))
}

function remove(): void {
  const nodes = selectedWithDiagram()
  if (nodes.length === 0) return
  const before = subDiagramsOf(currentDoc())
  useDoc.getState().linkSubDiagram(
    nodes.map((node) => node.id),
    null,
  )
  // A diagram that no shape opens any more is deleted with the link; say so, and how to get it back.
  const after = subDiagramsOf(currentDoc())
  const deleted = Object.values(before).filter((diagram) => !after[diagram.id])
  const from = nodes.length === 1 ? 'the shape' : plural(nodes.length, 'shape')
  if (deleted.length === 0) toast(`Took the diagram out of ${from}. Other shapes still open it.`)
  else if (deleted.length === 1) toast(`Removed the diagram ${named(deleted[0])} from ${from}. ${undoHint()}`)
  else toast(`Removed ${deleted.length} diagrams from ${from}. ${undoHint()}`)
}

/* ------------------------------------------------------------ apply to similar */

interface SimilarPlan {
  diagram: SubDiagram
  /** The shapes like the selected one that do not open its diagram yet. */
  targets: NodeItem[]
}

/**
 * What "apply the diagram to similar shapes" would do right now, or null when the selected shape has no
 * diagram to hand on. Shapes that already open that diagram are left out: there is nothing to do for them.
 */
function similarPlan(by: SimilarBy): SimilarPlan | null {
  const node = onlySelectedNode()
  const diagram = diagramOf(node)
  if (!node || !diagram) return null
  const targets = similarNodes(currentDoc(), node, by).filter((other) => other.explodesTo !== diagram.id)
  return { diagram, targets }
}

/**
 * The four ways of being "the same". The titles are the words of the View menu ("Use this diagram for" and the
 * row under it) written out, so the palette, the menu and the context menu name the command alike; `alike` is
 * how a toast describes the shapes that were found. "Apply" was this command's first name and "Also use it for"
 * is the panel's: both stay findable through the keywords.
 */
const SIMILAR: Array<{ by: SimilarBy; title: string; alike: string; keywords: string }> = [
  {
    by: 'type',
    title: 'Use this diagram for everything of the same type',
    alike: 'of the same type',
    keywords: 'concept kind similar alike matching every all shapes also apply link share reuse explode inside',
  },
  {
    by: 'shape',
    title: 'Use this diagram for everything of the same shape',
    alike: 'of the same kind',
    keywords: 'kind outline form similar alike matching every all shapes also apply link share reuse explode inside',
  },
  {
    by: 'text',
    title: 'Use this diagram for everything with the same text',
    alike: 'with the same text',
    keywords: 'label name words similar alike matching every all shapes also apply link share reuse explode inside',
  },
  {
    by: 'colour',
    title: 'Use this diagram for everything of the same colour',
    alike: 'with the same colour',
    keywords: 'color fill similar alike matching every all shapes also apply link share reuse explode inside',
  },
]

/** Links every similar shape to the selected shape's diagram, as one undo step, and says how many. */
function applySimilar(by: SimilarBy, alike: string): void {
  const plan = similarPlan(by)
  if (!plan || plan.targets.length === 0) return
  const ids: ID[] = plan.targets.map((node) => node.id)
  // Shapes that had another diagram give it up; one that nothing else opens is deleted with the link.
  const replaced = plan.targets.filter((node) => !!diagramOf(node)).length
  const before = subDiagramsOf(currentDoc())
  useDoc.getState().linkSubDiagram(ids, plan.diagram.id)
  const after = subDiagramsOf(currentDoc())
  const deleted = Object.values(before).filter((diagram) => !after[diagram.id])
  const linked = `Linked ${plural(ids.length, 'shape')} ${alike} to ${named(plan.diagram)}.`
  if (replaced === 0) toast(linked, 'success')
  else if (deleted.length === 0) toast(`${linked} ${replaced} of them had another diagram, which other shapes still open. ${undoHint()}`, 'success')
  else if (deleted.length === 1) toast(`${linked} This deleted the diagram ${named(deleted[0])}, which nothing else opens. ${undoHint()}`, 'success')
  else toast(`${linked} This deleted ${deleted.length} diagrams that nothing else opens. ${undoHint()}`, 'success')
}

/** How many diagrams applying this one would delete: the ones only the shapes about to be re-linked open. */
function wouldDelete(plan: SimilarPlan): number {
  const going = new Set(plan.targets)
  // Shapes anywhere in the document may open a diagram, not only the ones on the stage.
  const others = new Set(
    allNodes(currentDoc())
      .filter((placed) => !going.has(placed.node))
      .map((placed) => placed.node.explodesTo),
  )
  return new Set(plan.targets.map((node) => node.explodesTo).filter((id) => id && id !== plan.diagram.id && !others.has(id))).size
}

function similarCommand({ by, title, alike, keywords }: (typeof SIMILAR)[number]): CommandDef {
  return {
    id: `diagram.applySimilar.${by}`,
    title,
    group: 'View',
    keywords,
    run: () => applySimilar(by, alike),
    enabled: () => (similarPlan(by)?.targets.length ?? 0) > 0,
    meta: {
      hint: () => {
        const plan = similarPlan(by)
        if (!plan) return 'Select a shape that has a diagram inside'
        if (plan.targets.length === 0) return `No other shape ${alike} is left`
        const lost = wouldDelete(plan)
        const also = `${plural(plan.targets.length, 'shape')} would open it too`
        // What is lost comes first: a row has room for a few words only, and the warning must not be the part cut.
        return lost === 0 ? also : `Deletes ${lost === 1 ? 'a diagram' : `${lost} diagrams`} only they open now. ${also}`
      },
    },
  }
}

export function diagramCommands(): CommandDef[] {
  return [
    {
      // One name wherever the command shows (visual-chrome-1): the View menu, the shape's menu and the toolbar
      // all say "Open the diagram inside". "Explode" is the owner's word for it and what it was called here, so
      // typed out it still leads straight to this command.
      id: 'diagram.open',
      title: 'Open the diagram inside',
      group: 'View',
      keys: ['Mod+Enter'],
      keywords: 'explode exploding shape own enter go into drill down detail nested sub-diagram subdiagram child expand',
      run: open,
      enabled: () => onlySelectedNode() !== null && !inTransition(),
      meta: {
        hint: () => {
          const node = onlySelectedNode()
          if (node && opensItsLink(node)) return OPENS_LINKED
          const diagram = diagramOf(node)
          return diagram ? `Opens ${named(diagram)}` : 'Starts an empty diagram inside the selected shape'
        },
        names: ['Explode'],
      },
    },
    {
      // No key: the strip, the list of commands and the menus are its doors.
      id: 'diagram.openInTab',
      title: 'Open the diagram inside in a new tab',
      group: 'View',
      keywords: 'explode exploding shape tab strip own beside keep bookmark place nested sub-diagram subdiagram',
      run: openInTab,
      enabled: () => whyNoTab() === undefined && !inTransition(),
      meta: {
        hint: 'Its tab stands right of the tab of this drawing',
        unavailable: whyNoTab,
      },
    },
    {
      id: 'diagram.close',
      title: 'Back to the diagram above',
      group: 'View',
      keys: ['Shift+Mod+Enter'],
      keywords: 'collapse close leave exit out up outside outer parent return shape sub-diagram subdiagram escape',
      run: collapseDiagram,
      enabled: () => isInsideSubDiagram(currentDoc()) && !inTransition(),
      meta: { hint: 'Esc does the same once there is nothing else to cancel', names: ['Collapse'] },
    },
    {
      id: 'diagram.root',
      title: 'Back to the top',
      group: 'View',
      keywords: 'main diagram go close collapse all every root home leave exit out up outermost sub-diagram subdiagram',
      run: closeToRoot,
      enabled: () => isInsideSubDiagram(currentDoc()) && !inTransition(),
      meta: { hint: 'Closes every diagram that is open, back to the main one' },
    },
    {
      // exploding-9: the name of the open diagram could only be changed by pressing it in the breadcrumb.
      id: 'diagram.rename',
      title: 'Rename this diagram',
      group: 'View',
      keywords: 'name title label inside inner open breadcrumb trail sub-diagram subdiagram nested',
      run: () => {
        const ui = useUI.getState()
        // The name is edited in the breadcrumb of the top bar, so the interface has to be there.
        if (!ui.showUI) ui.setShowUI(true)
        ui.setRenamingDiagram(true)
      },
      enabled: () => isInsideSubDiagram(currentDoc()) && !inTransition(),
      meta: { hint: 'The one open inside a shape, not the whole document' },
    },
    {
      id: 'diagram.create',
      title: 'Create a diagram inside',
      group: 'View',
      keywords: 'new empty add make give shape explode sub-diagram subdiagram nested detail child',
      run: create,
      enabled: () => {
        const node = onlySelectedNode()
        return node !== null && !diagramOf(node)
      },
      meta: { hint: 'Without opening it' },
    },
    {
      id: 'diagram.remove',
      title: 'Remove the diagram inside',
      group: 'View',
      keywords: 'delete unlink detach clear take out shape explode sub-diagram subdiagram nested',
      run: remove,
      enabled: () => selectedWithDiagram().length > 0,
      meta: { hint: 'The diagram is deleted when no other shape opens it' },
    },
    {
      // The three about the copy that the workspace keeps of a linked diagram run only by a person's press:
      // a row of the shape's own menu runs the same command.
      id: 'diagram.checkLinked',
      title: COPY_COMMANDS.check,
      group: 'View',
      run: aboutCopy(checkByPress),
      enabled: () => copyAddress() !== undefined,
      meta: {
        hint: () => {
          const asked = copyAddress()
          if (!asked) return 'Asks the host whether the diagram has changed'
          return isChecking(asked.address) ? `Stops asking ${asked.host}` : `Asks ${asked.host} whether the diagram has changed`
        },
        unavailable: NEEDS_ADDRESS,
      },
    },
    {
      id: 'diagram.updateLinked',
      title: COPY_COMMANDS.update,
      group: 'View',
      run: aboutCopy(takeUpdate),
      enabled: () => copyMet()?.changed === true,
      meta: {
        hint: 'The changed diagram, in a new tab',
        unavailable: () => (copyAddress() ? `No update is known of it: choose “${COPY_COMMANDS.check}” first` : NEEDS_ADDRESS),
      },
    },
    {
      id: 'diagram.previousLinked',
      title: COPY_COMMANDS.previous,
      group: 'View',
      run: aboutCopy(takePrevious),
      enabled: () => copyMet()?.previous === true,
      meta: {
        hint: () => previousHint(inPlace(copyMet())),
        unavailable: () => (copyAddress() ? 'No copy from before an update is known of it' : NEEDS_ADDRESS),
      },
    },
    {
      // The yes to checks that the app makes by itself is this browser's to keep: switching it asks no host.
      id: 'diagram.itselfLinked',
      title: COPY_COMMANDS.itself,
      group: 'View',
      run: aboutCopy(switchYes),
      enabled: () => copyAddress() !== undefined,
      checked: checksItself,
      meta: {
        hint: () => {
          const host = copyAddress()?.host
          if (host === undefined) return 'Whether going inside asks the host for changes'
          if (!checksItself()) return `Off for this address: going inside asks ${host} nothing`
          return `On for this address: going inside asks ${host}, once a day at the most, and keeps a changed diagram beside your copy`
        },
        unavailable: NEEDS_ADDRESS,
      },
    },
    {
      // Forgetting asks first, in a window of its own: only the answer there removes anything.
      id: 'diagram.forgetLinked',
      title: COPY_COMMANDS.forget,
      group: 'View',
      run: aboutCopy(askToForget),
      enabled: () => copyAddress() !== undefined,
      meta: { hint: 'Asks first, then removes the kept copy', unavailable: NEEDS_ADDRESS },
    },
    {
      // The list shows, and forgets only by the question of a forget: opening it changes nothing, so it can always run.
      id: 'diagram.keptLinked',
      title: COPY_COMMANDS.list,
      group: 'View',
      run: () => void openKeptList(),
      meta: { hint: 'Every copy that this workspace keeps, with Forget for each' },
    },
    ...SIMILAR.map(similarCommand),
  ]
}
