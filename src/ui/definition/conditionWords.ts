/**
 * THE WORDS OF A GATE's CONDITIONS under "When a person is asked" (./Conditions.tsx): each condition as a row
 * says it, in front of its value. This file imports nothing, so that a browser case reads the same words.
 */

/** The conditions that a definition file names, each by what its row says. */
const CONDITION_WORDS: Readonly<Record<string, string>> = {
  'change-risk': 'The risk of the change is at least',
  touches: 'The change touches',
  'change-size': 'The change is larger than',
  'service-tier': 'The service is of tier',
  'health-failing': 'A health signal fails or is missing',
  'first-exposure': 'Customers see the change for the first time',
  attempts: 'The same act was tried more often than',
  'open-incident': 'An incident is open',
  'provider-new': 'The provider is new to us',
  'slot-is': 'The slot is one of',
  holds: 'The slot keeps data of the kind',
  'move-is': 'The move is one of',
  'data-size': 'More data must be copied than',
  'data-leaves-region': 'Data leaves its region',
  'commitment-term': 'The product asks for a commitment',
  'widens-agent-rights': 'Agents get wider rights',
  'no-way-back': 'A step cannot be undone',
  other: 'Another reason',
}

/** What the row of a condition says; its name as a file writes it where no words are laid for it. */
export const conditionSays = (when: string): string => (Object.hasOwn(CONDITION_WORDS, when) ? CONDITION_WORDS[when] : when)

/** What the row of a condition says that is shown as its fact writes it: over its field, and as the field's name. */
export const AS_WRITTEN = 'A condition as written'
