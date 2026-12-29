import { EXTENSION_LIMITS } from '../format'
import { PACK_LIMITS } from './manifest'

/**
 * The standing sentences that an install of a pack says of a view or a rule that the pack brings: what the
 * workspace keeps under its id, why it is left, and what became of it. Each is typed here and nowhere else.
 *
 * It holds sentences and reads two bounds that they name, no more: the window that installs packs looks its few
 * words up by these sentences (src/ui/packs), so nothing that plans, adds or draws may be imported here.
 */

/** Why a member is left. Fixed words: no sentence says a name, an id or a word of a pack or of what stands. */
export const PLAN_SAYS = {
  shipsName: 'The app ships one under this name, and a pack adds nothing under a name that ships.',
  shipsNameDrawn: 'Its name reads as the name of one that the app ships, written in other letters, and a pack adds nothing under such a name.',
  shipsId: 'The app ships one under this id, and a pack adds nothing under an id that ships.',
  unread: 'A file that the app does not read is kept under this id.',
  otherKind: 'An extension of another kind is kept under this id, and an extension keeps its kind: take that one out first.',
  takenOut: 'One of this id was taken out and can still be put back: adding this one would end that.',
  added: 'One of this id is added already and differs from this one.',
  offered: 'One of this id is offered and not added.',
  keptNameDrawn: 'Its name reads as the name of one that is kept here, written in other letters, and a pack adds nothing under such a name.',
  keptName: 'One that is kept here has this name under another id, and a pack adds no second one under a name that is kept.',
  full: `The workspace would hold more than ${EXTENSION_LIMITS.extensions} extensions, the most there can be: take one out first.`,
  linked: '"extensions" in the workspace is a link, not a real folder, so nothing is kept there.',
  second: 'A member before it in this pack has the same id.',
  earlierPack: 'A pack before this one in the same install brings one of this id.',
  earlierNameDrawn: 'Its name reads as the name of one before it in this install, written in other letters, and such a name is added once.',
  earlierName: 'One before it in this install has this name under another id, and a name is added once.',
  pastTheMost: `A pack brings ${PACK_LIMITS.extensionFiles} extensions at the most, and this one comes after them.`,
  unknown: 'What the workspace holds could not be read, so nothing is added.',
  notAMember: 'This is not a view or a rule as the check of a pack reads one.',
} as const

/**
 * The first words of what a card says of a member where a workspace was asked: what follows is of that workspace
 * on this day, and no more a thing that the member does once it is added.
 */
export const IN_WORKSPACE_FIRST = 'In this workspace today:'

/** What the workspace keeps under the id of a member that the plan of an install would add, and of one that it finds the same. */
export const KEPT_SAYS = { add: 'Nothing is kept under this id.', same: 'The same one is added.' } as const

/** The sentences of the adding. Fixed words: none says a name or an id. */
export const ADD_SAYS = {
  notShown: 'What was shown before the yes did not say that this one is added, so it is not added.',
  freeNow: 'It was shown as one that is not added. Nothing is in its way now: install again to be asked for it.',
  same: 'The same one is added already: nothing changes.',
  readAgain: 'Its file did not read the same a second time, so it is not added.',
  keptMoved: 'What is kept under this id is not what it was when this was shown, so it is not added.',
  notTried: 'The app did not say whether one before it was added, so it was not tried. Install again to be asked for it.',
  noAnswer: 'No answer came back that can be read, so it is not known whether it was added: File, Extensions shows what is added.',
} as const

/** Why a member was not added where its pack was not written. */
export const WITHOUT_ITS_PACK = 'Its pack was not installed, so this was not tried.'
