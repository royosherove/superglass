import type { CommandDef } from '../../commands/meta'
import { useUI } from '../../store/uiStore'
import { factsNow } from './facts'
import { openCard } from './open'
import { saysSomething } from './when'
import type { WhatIsItem } from './when'

/**
 * The command of the card that says what a shape is: `whatIs.open`, "What is this shape?", opens the card of
 * the one selected shape or connector with the keyboard in it (./OpenCard.tsx), in both interfaces. It is how a
 * person who builds by keys reads a long explanation, follows its links and goes into the diagram inside (a
 * whole factory is built from the keyboard, by a person who knows few shortcuts).
 */

export const WHAT_IS_OPEN = 'whatIs.open'

const SELECT_ONE = 'Select one shape first'
/** Said of a shape with no card; of a connector in Basic alone, where one that shows no explanation has none: in AI factory every connector has a card. */
const NOTHING_TO_SAY = { shape: 'This shape has nothing to say', connector: 'This connector has nothing to say' } as const

/** The one selected shape or connector; null where nothing is selected, or more than one item. */
function selectedAlone(): WhatIsItem | null {
  const { nodeIds, edgeIds } = useUI.getState().selection
  if (nodeIds.length + edgeIds.length !== 1) return null
  return nodeIds.length === 1 ? { node: nodeIds[0] } : { connector: edgeIds[0] }
}

/** The selected item, where it has a card (`saysSomething` of ./when.ts). */
function selectedWithCard(): WhatIsItem | null {
  const item = selectedAlone()
  return item && saysSomething(factsNow(), item) ? item : null
}

function openSelected(): void {
  const item = selectedWithCard()
  if (item) openCard(item, 'keys')
}

/** Why the card cannot be opened: nothing single is selected, or what is selected has no card. */
function whyNot(): string {
  const item = selectedAlone()
  if (!item) return SELECT_ONE
  return 'node' in item ? NOTHING_TO_SAY.shape : NOTHING_TO_SAY.connector
}

/** The row's second line: what the card of what is selected holds. "Travel" stands in it and is no keyword: the list reads a keyword in Basic too, where the word plays the data flow. */
const OPENS = {
  // The card holds the map of what comes in and goes out in AI factory alone (src/ui/neighbours): Basic's row says what it always said.
  basic: 'Opens the card of what is selected: Tab walks it, Esc closes it',
  shape: 'Opens its card. Travel by what comes in and goes out: Enter goes to one',
  // The keyboard starts on the shape the connector arrives at (src/ui/neighbours/LineEnds.tsx).
  connector: 'Opens its card: what the connector is and the two shapes it joins. Enter goes where it leads',
} as const

function whatItOpens(): string {
  if (useUI.getState().appMode !== 'factory') return OPENS.basic
  const item = selectedAlone()
  return item && 'connector' in item ? OPENS.connector : OPENS.shape
}

export function whatIsCommands(): CommandDef[] {
  return [
    {
      id: WHAT_IS_OPEN,
      title: 'What is this shape?',
      group: 'View',
      keywords: 'explanation card about read more preview inside neighbours neighbors connected related inputs outputs comes in goes out feeds leads where does map',
      run: openSelected,
      enabled: () => selectedWithCard() !== null,
      meta: { hint: whatItOpens, unavailable: whyNot },
    },
  ]
}
