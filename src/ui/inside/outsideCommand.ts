import { createElement } from 'react'
import { currentDoc } from '../../commands/context'
import { commandUnavailable } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { OUT_OF_DIAGRAM } from '../../commands/presentIds'
import { backgroundOf } from '../../model/backgroundOf'
import { isInsideSubDiagram, trailOf } from '../../model/diagrams'
import type { ID } from '../../model/types'
import { useDiagramTransition, whenDiagramSteady } from '../../scene/diagramTransition'
import { tiedTo } from '../../scene/inside/rimLayout'
import type { RimArrow } from '../../scene/inside/rimLayout'
import { drawnRim } from '../../scene/inside/rimSource'
import { useUI } from '../../store/uiStore'
import { ShapePicture } from '../inspector/pictures'
import type { MenuItem } from '../kit'
import { contentAt } from './ends'
import { goOutside, nothingGoes } from './goOutside'
import { PICTURE_PX } from './insideMenu'
import { pressOf } from './outsideDoor'
import { openInsideList } from './rimMenu'
import { shapeThere } from './shapeThere'
import { GO_OUTSIDE_WORDS } from './words'

/**
 * "Go to a shape outside this diagram": the keyboard's way out of a diagram inside a shape, by a connector
 * that leads in or out of it. Its ways are the rim arrows that are drawn: with ONE shape of the inside
 * selected that a way says or the app chooses, the ways of that shape; else every way. Where they lead to one
 * shape outside it goes at once; to several, a list opens under the breadcrumb with one row for each shape
 * outside, the keyboard in it. The going is the one door's (`goOutside`).
 */

export const GO_OUTSIDE = 'diagram.goOutside'

/** A shape outside the open diagram, with the first rim arrow that leads to it. */
interface Outside {
  id: ID
  name: string
  arrow: RimArrow
}

/** The rim arrows that are drawn for the open diagram, in the rim's order. */
function rim(): readonly RimArrow[] {
  const ui = useUI.getState()
  return drawnRim(currentDoc(), ui.appMode === 'factory', ui.activeLayerId)
}

/** The ways the command goes by now, and the selected shape of the inside they are the ways of, if they are one shape's. */
function ways(): { arrows: readonly RimArrow[]; from: ID | undefined } {
  const arrows = rim()
  const { selection } = useUI.getState()
  const only = selection.nodeIds.length === 1 && selection.edgeIds.length === 0 ? selection.nodeIds[0] : undefined
  const ofShape = only === undefined ? [] : arrows.filter((arrow) => tiedTo(arrow) === only)
  return ofShape.length > 0 ? { arrows: ofShape, from: only } : { arrows, from: undefined }
}

/** The shapes outside that some ways lead to, each once, in the rim's order. */
function outsides(arrows: readonly RimArrow[]): Outside[] {
  const found = new Map<ID, Outside>()
  for (const arrow of arrows) {
    if (arrow.outside && !found.has(arrow.outside.id)) found.set(arrow.outside.id, { ...arrow.outside, arrow })
  }
  return [...found.values()]
}

/** The list of several shapes outside, under its heading: for each its picture, its name and the first words of its plate ("from", "to", "calls"). */
function rows(shapes: readonly Outside[], from: ID | undefined): MenuItem[] {
  const doc = currentDoc()
  const above = contentAt(doc, 'above')
  const heading: MenuItem = { type: 'label', label: GO_OUTSIDE_WORDS.several(shapes.length) }
  const each = shapes.map(({ id, name, arrow }): MenuItem => ({
    id: `outside.${id}`,
    label: name,
    note: arrow.words.slice(0, arrow.words.indexOf(name)).trim(),
    icon: above?.nodes[id] ? createElement(ShapePicture, { node: shapeThere(doc, above.nodes[id]), background: backgroundOf(doc), size: PICTURE_PX }) : undefined,
    onSelect: (click) => {
      goOutside({ edgeId: arrow.edgeId, end: arrow.end }, from, pressOf(click))
    },
  }))
  return [heading, ...each]
}

/** Where the list of several opens: under the breadcrumb, which names the diagram that is left. */
function underBreadcrumb(): { x: number; y: number } {
  const crumbs = document.querySelector('[data-testid="diagram-breadcrumb"]')?.getBoundingClientRect()
  return crumbs ? { x: crumbs.left, y: crumbs.bottom + 4 } : { x: 16, y: 16 }
}

/** True where the command has somewhere to go: a diagram inside is open and a rim arrow of it names a shape outside. */
const leadsOut = (): boolean => isInsideSubDiagram(currentDoc()) && outsides(rim()).length > 0

/** True where connectors meet the shape the person came through: they leave the open diagram, drawn at its rim or not. */
function connectorsLeave(): boolean {
  const trail = trailOf(currentDoc())
  const frame = trail[trail.length - 1]
  return frame !== undefined && Object.values(frame.edges).some((edge) => edge.source.nodeId === frame.viaNodeId || edge.target.nodeId === frame.viaNodeId)
}

/** Why the row is greyed inside a diagram with no link at its rim: no connector leaves it, or the diagram holds no shape that one that leaves could be tied to. */
const noLinkWords = (): string => (connectorsLeave() ? GO_OUTSIDE_WORDS.noneTied : GO_OUTSIDE_WORDS.noWay)

function go(): void {
  // Before a room the door goes nowhere: neither does a list of ways open.
  if (nothingGoes() || !leadsOut()) return
  const { arrows, from } = ways()
  const shapes = outsides(arrows)
  if (shapes.length === 1) {
    const { arrow } = shapes[0]
    goOutside({ edgeId: arrow.edgeId, end: arrow.end }, from)
    return
  }
  // A command is run by keys as often as not: its list stands on its first row, and Enter goes.
  openInsideList(rows(shapes, from), underBreadcrumb(), GO_OUTSIDE_WORDS.several(shapes.length), 'keys')
}

/**
 * Pressed while a diagram is still arriving (in, and out again at once), the command waits for the stage and
 * goes then: the door refuses a going while another change of diagram runs, and a key that did nothing and said
 * nothing would be lost.
 */
function run(): void {
  if (useDiagramTransition.getState().steady) go()
  else void whenDiagramSteady().then(go)
}

export function outsideCommands(): CommandDef[] {
  return [
    {
      id: GO_OUTSIDE,
      title: GO_OUTSIDE_WORDS.title,
      group: 'View',
      // Beside Mod+Enter and Shift+Mod+Enter, which go in and up: Option+Cmd+Enter on a Mac.
      keys: ['Alt+Mod+Enter'],
      // Not "exit": that word leads to "Full screen", and a new command takes no leading row (the list's hand lays rows).
      keywords: 'leave outside external link neighbour connected up',
      run,
      enabled: leadsOut,
      meta: {
        hint: GO_OUTSIDE_WORDS.hint,
        // At the top diagram: the sentence "Back to the diagram above" is greyed with there, read from that command.
        unavailable: () => (!isInsideSubDiagram(currentDoc()) ? commandUnavailable(OUT_OF_DIAGRAM) : outsides(rim()).length === 0 ? noLinkWords() : undefined),
      },
    },
  ]
}
