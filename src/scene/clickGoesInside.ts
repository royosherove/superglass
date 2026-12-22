import type { ID } from '../model/types'

/**
 * Who answers a click that goes inside a shape: on the chip in a shape's corner (./nodes/NodeBadge.tsx) and on
 * the row of a shape's menu that opens its diagram (./overlay/contextMenu.ts).
 *
 * With Ctrl held (Cmd on a Mac) such a click gives the diagram inside the shape a tab on the strip of open
 * diagrams, and neither the chip nor the menu can name the tabs: the still stage of the embedded viewer draws
 * the chip too, and whatever draws the stage would load the tabs, the places visited and the list of recent
 * diagrams with them. So who answers is said here once, as the app's commands load
 * (src/commands/defs/diagrams.ts), and asked for here. The embedded viewer says its own: a reader's way in,
 * which makes no diagram and gives no tab (src/embed/viewer/wayInside.ts). While nobody has been said to
 * answer, every click is a plain one.
 */
type AnswersClick = (click: MouseEvent | undefined, nodeId: ID, plain: () => void) => void

let answerer: AnswersClick | undefined

/** Says who answers a click that goes inside a shape from now on. */
export function clicksInsideAreAnsweredBy(answers: AnswersClick): void {
  answerer = answers
}

/**
 * Has a click that goes inside a shape answered: `plain` is what the click does with no key held. A row that a
 * key chose has no click to hand over.
 */
export function goInsideByClick(click: MouseEvent | undefined, nodeId: ID, plain: () => void): void {
  if (answerer) answerer(click, nodeId, plain)
  else plain()
}
