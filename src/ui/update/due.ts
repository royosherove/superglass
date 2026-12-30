/**
 * Whether the card of a newer version is due in a page load: the last card in the rule of one card a page load.
 * It never stands in a load that has another card to show, and it stays away for the version that its cross
 * closed.
 */

export interface UpdateCardFacts {
  /** The newer version that the server names. */
  latest: string
  /** The version that the cross closed, or null where none was. */
  skipped: string | null
  /** A card of a first run was due in this page load: the offer of tutorials, or the card that says the app is agent native. */
  firstCard: boolean
  /** The welcome card is this page load's. */
  welcome: boolean
  /** The first load in this browser started with nothing to bring back: on the first-run example, or blank where it could not be had. */
  firstRun: boolean
  /** The tab is a practice session. */
  practice: boolean
}

/** What a page load is, whatever the server says. */
export type LoadFacts = Omit<UpdateCardFacts, 'latest' | 'skipped'>

/** Pure. Whether this page load may show the card at all, whatever version is out. */
export function loadMayShow({ firstCard, welcome, firstRun, practice }: LoadFacts): boolean {
  return !(firstCard || welcome || firstRun || practice)
}

/** Pure. A closed version is held against the newer one by equality: that the newer one is newer than the one that runs is held where the answer is read (`news.ts`). */
export function updateCardDue(facts: UpdateCardFacts): boolean {
  return loadMayShow(facts) && facts.latest !== facts.skipped
}
