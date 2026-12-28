import type { ExplainedSelection } from '../../model/explanation'
import { ADD_PICTURE } from '../../model/explanationRead'
import type { SimilarBy } from '../../model/diagrams'
import type { NodeItem } from '../../model/types'
import { SIMILAR_CHOICES } from '../inspector/diagramLinks'

/**
 * Every sentence of an explanation's doors (the commands, the right-click rows, the side panel's section, the
 * dialog): said once, here. The thing is called "explanation" wherever a person reads; "comment", "note" and
 * "tooltip" find it in the list of commands and never name it.
 */

export const SECTION = 'Explanation'
export const REMOVE_TITLE = 'Remove the explanation'
/** The words people call an explanation by: they find its commands in the list and never name it. */
const CALLED = 'explain comment note describe annotate about tooltip hover card why'
/**
 * What finds the door to the dialog: what the thing is called, the verbs of writing, and the small words typed
 * with them ("edit my explanation", "open this explanation"). The door's title follows the selection
 * (`explainLabel`), so the verb of the title that is not in force stands here too.
 */
export const WRITE_KEYWORDS = `${CALLED} edit change write rewrite update open add my own words this`
/**
 * What finds the command that removes: the verbs of removing, and no word that means writing. Enter runs the
 * first row of the list: with "edit" here, "edit the explanation" took a person's words off the item.
 */
export const REMOVE_KEYWORDS = `delete clear erase discard take off ${CALLED}`
export const SELECT_FIRST = 'Select a shape or a connector first'
export const NONE_TO_REMOVE = 'Nothing selected shows an explanation'
export const WRITE_HINT = 'Words and pictures of your own that show on the shape or the connector'
/** More words that find the door to the dialog in the list of commands: a picture is added there. */
export const PICTURE_KEYWORDS = 'picture image screenshot photo'

const counted = (count: number, one: string): string => (count === 1 ? `1 ${one}` : `${count} ${one}s`)

/** What is selected, as the object of a sentence: "this shape", "this connector", "4 shapes", "3 items". */
function theseItems({ shapes, connectors }: Pick<ExplainedSelection, 'shapes' | 'connectors'>): string {
  if (shapes + connectors === 1) return shapes === 1 ? 'this shape' : 'this connector'
  if (connectors === 0) return `${shapes} shapes`
  return shapes === 0 ? `${connectors} connectors` : `${shapes + connectors} items`
}

/** The dialog's heading: "Explain this shape", "Explain 4 shapes". */
export const dialogTitle = (selection: Pick<ExplainedSelection, 'shapes' | 'connectors'>): string => `Explain ${theseItems(selection)}`

/** Above the field, where items outside the selection show the explanation too. */
export const othersSentence = (others: number): string => `${counted(others, 'other item')} ${others === 1 ? 'shows' : 'show'} this explanation.`

/** Whose words are about to be replaced, as the object of a sentence: "what 1 of them shows", "what 2 of them show". */
const whatTheyShow = (items: number): string => `what ${items} of them ${items === 1 ? 'shows' : 'show'}`

/** Above the field, where the selected items do not all show the same explanation. */
export function replacesSentence({ shapes, connectors, explained }: Pick<ExplainedSelection, 'shapes' | 'connectors' | 'explained'>): string {
  return `These ${shapes + connectors} items do not show the same explanation. What you write here replaces ${whatTheyShow(explained)}.`
}

/** Above the field, where the explanation holds what no mark says (a script wrote stars that are words): said before it is changed. */
export const NOT_AS_MARKS = 'Not all of this explanation can be written as marks. If you change it here, it is kept as shown beside the field.'

/** The two buttons of equal weight that stand in the place of "Done" where an explanation is shared. */
export const forAll = (all: number): string => `Change it for all ${all}`
/** The selected items alone, as a button's last words: "this one", "these 3". */
const theseAlone = (selected: number): string => (selected === 1 ? 'this one' : `these ${selected}`)
export const forThese = (selected: number): string => `Change it for ${theseAlone(selected)}`

export const DONE = 'Done'
export const CANCEL = 'Cancel'
export const FIELD = 'The words'
export const FIELD_HELP = 'Two stars make a word **strong**, one makes it *stand out*. A line that begins with "- " is a list; with "# ", a heading.'
export const LOOK = 'As the card will show it'
export const LOOK_EMPTY = 'Nothing yet. What you write shows here as you type.'
/** The card's button under words that are cut: it opens the card with the words whole (src/ui/whatIs). */
export const MORE = 'More'
export const CUT_NOTE = `The card shows down to here. "${MORE}" on the card and the side panel show all of it.`
/** The switch under the look: the card as large as it is while someone presents, where the room reads it. */
export const AS_THE_ROOM = 'As the room sees it'
export const LOSE_WORDS = 'Close without keeping what you wrote?'
export const KEEP_WRITING = 'Keep writing'
export const THROW_AWAY = 'Close and lose it'

/*
 * Where another wrote the explanation of a selected item while the dialog was open (an operation, a second
 * window): a press writes nothing, the dialog says so, shows what is there now, and the person chooses. The
 * sentence says that a change was made, not what it changed: the same words may have been written anew, the
 * explanation taken off, or the item itself be gone. What is there now, beside it, says which.
 */
export const MEANWHILE = 'A change was made here while you were writing, so nothing was written.'
/** In its place where it changed once more after the dialog said so. */
export const MEANWHILE_AGAIN = 'A change was made here again, so nothing was written.'
export const ONE_STAYS = 'Only one can stay: yours, or what is there now.'
/** Over what the selected items show now, drawn as the card draws it. */
export const THERE_NOW = 'What is there now'
/** The two choices of equal weight that stand in the place of "Done". */
export const KEEP_MINE = 'Keep mine'
/** In its place where items outside the selection still show the opened explanation: they keep theirs, and the button says so. */
export const keepMineFor = (selected: number): string => `${KEEP_MINE} for ${theseAlone(selected)}`
export const KEEP_THERE = 'Keep what is there now'
/** Among what is there now: the selected items that show no explanation, and those that are no longer in the drawing. */
export const nowNone = (none: number, selected: number): string => (selected === 1 ? 'No explanation.' : `${none} of them ${none === 1 ? 'shows' : 'show'} no explanation.`)
export const nowGone = (gone: number, selected: number): string => (selected === 1 ? 'It is no longer in the drawing.' : `${gone} of them ${gone === 1 ? 'is' : 'are'} no longer in the drawing.`)

/** The most hosts the line of new links names: the rest are counted. */
const HOSTS_NAMED = 3
/** The most letters the line says of one host. Of a longer one it says the END, which says where the link leads. */
const HOST_LETTERS = 40
const hostSaid = (host: string): string => (host.length > HOST_LETTERS ? `…${host.slice(-HOST_LETTERS)}` : host)
/**
 * Under the field while its reading holds a link that the opened explanation did not: how many, and where they
 * lead. The look beside the field shows 18 lines and does not scroll, so a link far down is said here.
 */
export function newLinksLine(links: number, hosts: readonly string[]): string {
  const more = hosts.length - HOSTS_NAMED
  return `${counted(links, 'new link')}: ${hosts.slice(0, HOSTS_NAMED).map(hostSaid).join(', ')}${more > 0 ? ` and ${more} more` : ''}`
}

/** The address a new link begins with, and the mark that ends a link's words with it: it is selected, to be typed over (./tools.ts). */
export const ADDRESS_TO_TYPE = 'https://'
export const LINK_END = `](${ADDRESS_TO_TYPE})`
/** Under the field for as long as a link in it waits for its address. */
export const LINK_HELP = 'A link is [its words](its address). Tab goes from the words to the address.'

/** The six buttons over the field, in their order: what each is called and what it wraps the selected words in. */
export const TOOLS = [
  { id: 'strong', label: 'Strong', chord: 'Mod+B', before: '**', after: '**', sample: 'strong words' },
  { id: 'em', label: 'Emphasis', chord: 'Mod+I', before: '*', after: '*', sample: 'words that stand out' },
  { id: 'code', label: 'Code', chord: undefined, before: '`', after: '`', sample: 'code' },
  { id: 'link', label: 'Link', chord: undefined, before: '[', after: LINK_END, sample: 'words of the link' },
  { id: 'list', label: 'List', chord: undefined, before: '- ', after: '', sample: 'one thing' },
  { id: 'heading', label: 'Heading', chord: undefined, before: '# ', after: '', sample: 'A heading' },
] as const

/** What the section says where the selection shows no explanation: true for the kind of item that is selected. */
export function whereItShows({ shapes, connectors }: Pick<ExplainedSelection, 'shapes' | 'connectors'>, only: NodeItem | undefined): string {
  const where =
    shapes + connectors > 1 ? 'on each of them' : connectors === 1 ? 'on this connector' : only?.kind === 'zone' ? "on this zone's title or outline" : 'on this shape'
  return `Words of your own. They show when the pointer rests ${where}.`
}

export const shownBySentence = (items: number): string => `Shown by ${counted(items, 'item')}`
/** The section shows three lines of an explanation until it is asked for the whole of it, who shows it and what is alike. */
export const SHOW_ALL = 'Show all'
export const SHOW_LESS = 'Show less'
export const USE_EXISTING = 'Use an existing explanation'
/** How an explanation is named in the list of those the drawing has: its first words, and how many items show it. */
export const existingLabel = (words: string, items: number): string => `${words.length > 60 ? `${words.slice(0, 59)}…` : words} (shown by ${items})`
export const SEVERAL_SHOWN = 'These items do not all show the same explanation.'
export const ALSO_USE = 'Also use it for'
export const USE_FOR = 'Use this explanation for'
export const REMOVE = 'Remove'
/** Under the field "Notes" of a shape (AI factory): which of the two is which. */
export const NOTES_OR_EXPLANATION = 'Notes are for the record. To say it on the shape itself, add an explanation.'

/** The four ways of being "the same", as the panel's "Also use it for" has them (`SIMILAR_CHOICES`), in an explanation's words. */
export const SAME: ReadonlyArray<{ by: SimilarBy; alike: string; row: string; title: string }> = SIMILAR_CHOICES.map(({ by, which }) => ({
  by,
  alike: which,
  row: `Everything ${which}`,
  title: `Use this explanation for everything ${which}`,
}))

export const SAME_KEYWORDS = 'same similar alike matching every all shapes also apply share reuse explain comment note'
export const SELECT_EXPLAINED = 'Select one shape that shows an explanation'
export const noneLeft = (alike: string): string => `No other shape ${alike} is left`

/** What a row of "the same" would do: what is lost comes first, since a row has room for a few words only. */
export function sameHint(pending: number, replaces: number): string {
  const also = `${counted(pending, 'shape')} would show it too`
  return replaces === 0 ? also : `Replaces ${whatTheyShow(replaces)}. ${also}`
}

/* ---------------------------------------------------------------- pictures */

/** The dialog's button that adds a picture: the marks' reader names it in a sentence of its own, so it is said in the model. */
export { ADD_PICTURE }
/** What the line of a new picture says until the person has typed what it shows: it is selected, so the next key replaces it. An operation writes the same line. */
export { PICTURE_SHOWS } from '../../model/noteDocPictures'
/** Under the field once the dialog has a picture in hand. */
export const PICTURE_HELP = 'A picture is a line of its own. Type what it shows between the square brackets; move the line to move the picture.'
/** Under the field, where a file that was chosen or pasted did not come in: `into` is what it was meant for, "an explanation". */
export const pictureTroubles = (into: string) =>
  ({
    unreadable: 'That file could not be read as a picture, so nothing was added. A PNG or a JPEG always works.',
    'too large': `That picture is too large for ${into}, so nothing was added. Save it as a JPEG, or make it smaller.`,
    'too heavy': `That picture is too large for ${into} (over 120 million pixels), so nothing was added. Crop it, or save it smaller.`,
  }) as const
export const PICTURE_TROUBLE = pictureTroubles('an explanation')
/** A picture that can be pressed: what the press does, and what the picture shows. */
export const SHOW_LARGER = 'Show larger'
export const showLarger = (alt: string): string => (alt === '' ? SHOW_LARGER : `${SHOW_LARGER}: ${alt}`)
/** In the place of a picture that is missing, that says no size and that has more pixels than are drawn: a written document says them too. */
export { PICTURE_MISSING, PICTURE_TOO_LARGE, PICTURE_UNSIZED } from '../../art/notHandedSays'
/** On a note whose pictures are not drawn while a stage draws as many as it holds at once: said once a note. */
export const PICTURES_WAIT = 'Zoom in to see the pictures of this note.'
/** On an image shape whose picture is not drawn while a stage draws as many pixels of pictures as it holds at once. */
export const PICTURE_WAITS = 'Zoom in to see this picture.'
/** After a picture or a video of the stage is saved whose frame left pictures bare: how many, and which files hold them all. */
export const picturesNotInFile = (count: number): string =>
  `${count === 1 ? '1 picture is' : `${count} pictures are`} not drawn in this file: export the diagram as SVG or PDF to get every picture.`
/** The large viewer over the stage: its heading where a picture does not say what it shows, and its one button. */
export const PICTURE = 'Picture'
/** The plate of a video: what stands for a name where a person gave none, and its one link, which says the site. */
export const VIDEO_UNNAMED = 'A video on YouTube'
export const OPEN_VIDEO = 'Open on YouTube'
/** The button of the editor that lays the line of a video, what stands in the place of its address until one is pasted over it, and the help under the field while it holds such a line. */
export const ADD_VIDEO = 'Add a video'
export const VIDEO_ADDRESS = 'paste the address of a video on YouTube'
export const VIDEO_HELP = 'A video is a line of its own: its name between the square brackets, its address on YouTube between the round ones. The card shows the name and a link, and loads nothing from YouTube.'
/** What a picture says to whoever cannot see it where its line has no words for what it shows: that it is a picture, and which one from the top. */
export const pictureNumbered = (number: number): string => `${PICTURE} ${number}`
export const CLOSE = 'Close'
/** Beside "Close" where the explanation has more pictures than one, and after the heading: which one is shown. */
export const PREVIOUS_PICTURE = 'Previous picture'
export const NEXT_PICTURE = 'Next picture'
export const whichPicture = (at: number, of: number): string => `${at + 1} of ${of}`
/** The command that shows the first picture of the explanation in hand large: its title, what finds it, and why it is greyed. */
export const SHOW_PICTURE_TITLE = "Show the explanation's picture large"
export const SHOW_PICTURE_KEYWORDS = 'picture image screenshot photo large larger zoom enlarge bigger big full view audience room'
/** Both stand on the command's row beside its title: short enough to be read whole there. */
export const SHOW_PICTURE_HINT = 'Over the stage, for a room to read'
export const NO_PICTURE_IN_HAND = 'Select or point at an item explained with a picture'

export const nowShow = (count: number, alike: string): string => `${counted(count, 'shape')} ${alike} now ${count === 1 ? 'shows' : 'show'} this explanation.`
export const removedFrom = (selection: Pick<ExplainedSelection, 'shapes' | 'connectors'>): string => `Removed the explanation from ${theseItems(selection)}.`
