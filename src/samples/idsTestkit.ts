/**
 * The examples that keep the ids their reader gave them, each with why. A hand gives an example readable ids
 * (l_, n_ and e_ with a word); the rows that ask those let these examples off, and every other standard holds
 * them as it holds every example.
 */
const READ_FROM_A_FOLDER = 'The ids of this drawing say the kind and the number of what was read, and they stay.'
export const KEEPS_ITS_IDS: Readonly<Record<string, string>> = {
  'open-factory-ticket-line': READ_FROM_A_FOLDER,
  'open-factory-page-line': READ_FROM_A_FOLDER,
}

/** The one standard of the examples that such a drawing is not held to, by its name. */
export const READABLE_IDS = 'its ids are readable'
