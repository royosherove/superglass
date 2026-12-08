import { currentDoc, toast } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { getCommand, registerCommands } from '../../commands/registry'
import type { SimilarBy } from '../../model/diagrams'
import { explainLabel, explainedSelection, explanationOf } from '../../model/explanation'
import type { ExplainedSelection } from '../../model/explanation'
import { readExplanation } from '../../model/explanationRead'
import type { Explanation, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { pointedAt } from './pointedAt'
import { sameOfSelection } from './same'
import type { SameRow } from './same'
import { largeOf, showLarge } from './shownLarge'
import {
  noneLeft,
  NONE_TO_REMOVE,
  NO_PICTURE_IN_HAND,
  nowShow,
  PICTURE_KEYWORDS,
  REMOVE_KEYWORDS,
  REMOVE_TITLE,
  removedFrom,
  SAME,
  sameHint,
  SAME_KEYWORDS,
  SELECT_EXPLAINED,
  SELECT_FIRST,
  SHOW_PICTURE_HINT,
  SHOW_PICTURE_KEYWORDS,
  SHOW_PICTURE_TITLE,
  WRITE_HINT,
  WRITE_KEYWORDS,
} from './words'

/**
 * The commands of an explanation: a person's own words on shapes and connectors (model/explanation.ts). In
 * both interfaces. `explain.write` opens the dialog for whatever is selected (./ExplainDialog.tsx);
 * `explain.remove` takes the explanation off it; `explain.showPicture` shows the pictures of the explanation in
 * hand large over the stage (./Viewer.tsx), while building and while presenting; and four in the manner of
 * `diagram.applySimilar.<by>` use the one selected shape's explanation for the shapes of the open diagram that
 * are the same as it.
 */

export const EXPLAIN_WRITE = 'explain.write'
export const EXPLAIN_REMOVE = 'explain.remove'
export const EXPLAIN_SHOW_PICTURE = 'explain.showPicture'
export const explainSame = (by: SimilarBy): string => `explain.applySimilar.${by}`

/** The shapes and connectors of the open diagram that are selected, and what they show. */
function selectedToExplain(): { nodeIds: ID[]; edgeIds: ID[]; shows: ExplainedSelection } {
  const { nodeIds, edgeIds } = useUI.getState().selection
  return { nodeIds, edgeIds, shows: explainedSelection(currentDoc(), nodeIds, edgeIds) }
}

const isSelected = (shows: ExplainedSelection): boolean => shows.shapes + shows.connectors > 0

/** What the door to the dialog is called right now: what it will do for the selection, as the side panel's button and the right-click row say it. */
function writeTitle(): string {
  const { nodeIds, edgeIds } = useUI.getState().selection
  return explainLabel(currentDoc(), nodeIds, edgeIds)
}

/**
 * A command's title is a fixed text in the registry, and what the door does follows what is selected. So the
 * command is registered again, in its place and with everything else as it was, whenever its title turns (as
 * `retitle` of ../../commands/defs/factory.ts does for the factory's own): the list of commands then calls the
 * door what every other place calls it, and "edit the explanation" finds it by its title.
 */
function retitleWrite(): void {
  const registered = getCommand(EXPLAIN_WRITE)
  const title = writeTitle()
  if (registered && registered.title !== title) registerCommands([{ ...registered, title }])
}

/* What the door does follows the selection and what the selected items show: its title follows both. */
useUI.subscribe((state, prev) => {
  if (state.selection !== prev.selection) retitleWrite()
})
useDoc.subscribe((state, prev) => {
  if (state.doc !== prev.doc) retitleWrite()
})

function removeExplanation(): void {
  const { nodeIds, edgeIds, shows } = selectedToExplain()
  useDoc.getState().explain(nodeIds, edgeIds, null)
  toast(removedFrom(shows), 'success')
}

/**
 * The explanation in hand that has a picture to show: of the selected shapes and connectors the first that shows
 * one, and with nothing selected (so it is while presenting) of the shape or the connector the pointer is on
 * (./pointedAt.ts: or was on, as the list of commands opened over it).
 */
function explanationWithPicture(): Explanation | undefined {
  const doc = currentDoc()
  const { selection } = useUI.getState()
  const selected = [...selection.nodeIds.map((id) => doc.nodes[id]), ...selection.edgeIds.map((id) => doc.edges[id])]
  const { node, connector } = pointedAt()
  const pointed = node !== null ? doc.nodes[node] : connector !== null ? doc.edges[connector] : undefined
  for (const item of selected.length > 0 ? selected : [pointed]) {
    const explanation = explanationOf(doc, item?.explainedBy)
    if (explanation && largeOf(explanation.blocks).length > 0) return explanation
  }
  return undefined
}

/** Shows the first picture of the explanation in hand large. Its blocks are read as they are shown, as the renderer reads them. */
function showPictureLarge(): void {
  const explanation = explanationWithPicture()
  if (explanation) showLarge(largeOf(readExplanation(explanation.blocks).blocks))
}

/** The one selected shape's explanation and what one way of being "the same" would do with it; null with anything else selected. */
function samePlan(by: SimilarBy): { explanation: Explanation; row: SameRow } | null {
  const { nodeIds, edgeIds } = useUI.getState().selection
  const { same } = sameOfSelection(currentDoc(), nodeIds, edgeIds)
  const row = same?.rows.find((one) => one.by === by)
  return same && row ? { explanation: same.explanation, row } : null
}

/** Names the selected shape's explanation on every shape that is the same, as one undo step, and says how many. */
function explainTheSame(by: SimilarBy, alike: string): void {
  const plan = samePlan(by)
  if (!plan || plan.row.pending.length === 0) return
  useDoc.getState().explain(plan.row.pending, [], plan.explanation.id)
  toast(nowShow(plan.row.pending.length, alike), 'success')
}

function sameCommand({ by, title, alike }: (typeof SAME)[number]): CommandDef {
  return {
    id: explainSame(by),
    title,
    group: 'Edit',
    keywords: SAME_KEYWORDS,
    run: () => explainTheSame(by, alike),
    enabled: () => (samePlan(by)?.row.pending.length ?? 0) > 0,
    meta: {
      hint: () => {
        const row = samePlan(by)?.row
        return row && row.pending.length > 0 ? sameHint(row.pending.length, row.replaces) : undefined
      },
      unavailable: () => (samePlan(by) ? noneLeft(alike) : SELECT_EXPLAINED),
    },
  }
}

export function explainCommands(): CommandDef[] {
  return [
    {
      id: EXPLAIN_WRITE,
      // What a press will do for the selection, and the title says so: `retitleWrite`.
      title: writeTitle(),
      group: 'Edit',
      keywords: `${WRITE_KEYWORDS} ${PICTURE_KEYWORDS}`,
      run: () => useUI.getState().openDialog('explain'),
      enabled: () => isSelected(selectedToExplain().shows),
      meta: { hint: WRITE_HINT, unavailable: SELECT_FIRST },
    },
    {
      id: EXPLAIN_REMOVE,
      title: REMOVE_TITLE,
      group: 'Edit',
      keywords: REMOVE_KEYWORDS,
      run: removeExplanation,
      enabled: () => selectedToExplain().shows.explained > 0,
      meta: { unavailable: () => (isSelected(selectedToExplain().shows) ? NONE_TO_REMOVE : SELECT_FIRST) },
    },
    {
      id: EXPLAIN_SHOW_PICTURE,
      title: SHOW_PICTURE_TITLE,
      group: 'View',
      keywords: SHOW_PICTURE_KEYWORDS,
      run: showPictureLarge,
      enabled: () => explanationWithPicture() !== undefined,
      meta: { hint: SHOW_PICTURE_HINT, unavailable: NO_PICTURE_IN_HAND },
    },
    ...SAME.map(sameCommand),
  ]
}
