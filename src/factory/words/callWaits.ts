/**
 * How the app says that the asker of a call gives up its place while it waits (the model's `parks`): the one
 * place these words are written. A call is a connector on which a shape asks another
 * and waits for the answer. With `parks` the asker FREES ITS PLACE: its place among the shape's "at once", and
 * with it any computer or sandbox it runs on, go to other work, and it takes them again when the answer comes.
 * Without it the asker KEEPS ITS PLACE, and both stand idle until the answer comes.
 *
 * Nowhere does the app say "lets go" alone: a person who meets the two words cannot know what is let go.
 * `./callWaits.test.ts` holds that no other file of the app writes these words.
 *
 * No import: the file is words.
 */

/**
 * Where two or three words fit (a chip, a tile, a step's line): "frees its place", "keeps its place"; of several
 * askers "free their place". Where it stands alone, `callWaitsSentence` goes with it on a resting pointer.
 */
export function callHoldsWords(frees: boolean, several = false): string {
  if (several) return frees ? 'free their place' : 'keep their place'
  return frees ? 'frees its place' : 'keeps its place'
}

/** In a list of what is set on a call: "frees its place while it waits", "keeps its place while it waits". */
export function callWaitsWords(frees: boolean): string {
  return `${callHoldsWords(frees)} while it waits`
}

/** Between an asker's name and whom it asks: "frees its place while it asks", "keep their place while they ask". */
export function callAsksWords(frees: boolean, several = false): string {
  return `${callHoldsWords(frees, several)} while ${several ? 'they ask' : 'it asks'}`
}

/** The row of a call in the Design tab, the name of its switch, and the ready-made change of a what-if. */
export const CALL_FREES_LABEL = 'Frees its place while it waits'

/** The button on the bar over a selected call, where the row's whole name has no room. */
export const CALL_FREES_SHORT = 'Frees its place'

/**
 * The same button from the bar's first step on (`plain` of src/ui/inspector/barSteps.ts): one word, so that the
 * bar over a call is as wide as it was when the button said two words, and stands where it stood.
 * What is freed is then said on a resting pointer and to a screen reader.
 */
export const CALL_FREES_SHORTEST = 'Frees'

/** Turning it on, as a thing to do: Bottleneck's lever, Build's fix, a what-if's name. */
export const FREE_ITS_PLACE = 'Free its place while it waits'

/** The ready-made what-if for the whole factory: every call that waits for a person or at a waiting place. */
export const FREE_THEIR_PLACE_FOR_PEOPLE = 'Free their place while waiting for people'

/** The button that tries it as a what-if. */
export const TRY_FREE_ITS_PLACE = 'Try: free its place while it waits'

/** Bottleneck, where this lever is tried before one more at once. */
export const FREEING_FIRST = 'Freeing its place first.'

/** Why the ready-made change for the whole factory has nothing to change. */
export const ALL_FREE_ALREADY = 'Every call to people here frees its place already.'

/**
 * What happens while the call waits, whichever way the switch stands: under the row in the Design tab, and on a
 * resting pointer and for a screen reader where the short words stand.
 */
export function callWaitsSentence(frees: boolean): string {
  return frees ? 'Until the answer comes, other work can use its place and any computer it runs on.' : 'Until the answer comes, its place and any computer it runs on stand idle.'
}

/** Build's fix, with the names of its two shapes: "Lead agent frees its place and what it uses while it waits for Reviewer to answer." */
export function callFreesFor(asker: string, asked: string): string {
  return `${asker} ${callHoldsWords(true)} and what it uses while it waits for ${asked} to answer.`
}

/**
 * The names these words replaced on 26 November 2026, each with the name it has now: a link, a script, the CLI
 * and the MCP server that learned a ready-made change or a shipped what-if by its old name still find it.
 */
const FORMER_NAMES: ReadonlyArray<readonly [was: string, now: string]> = [
  ['Lets go while it waits', CALL_FREES_LABEL],
  ['Let go while it waits', FREE_ITS_PLACE],
  ['Let go while waiting for people', FREE_THEIR_PLACE_FOR_PEOPLE],
]

const asTyped = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase()

/** The name a former name goes by now, however it was typed; any other name as it was given. */
export function nameNow(name: string): string {
  return FORMER_NAMES.find(([was]) => asTyped(was) === asTyped(name))?.[1] ?? name
}
