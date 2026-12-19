/*
 * THE TABLE OF REWORDINGS of the simple UI (UI-v2): no sentence shown there names a part that the simple UI
 * does not show. The classic UI's sentences name its menus by their place, its list of commands by an old
 * name and an open drawing as a tab; in the simple UI the nine menus are the rows of one button, and an open
 * drawing is a row under the drawing's name. Every message that the place line hears passes through this
 * table before it is said at the line's right; a pop-up is not reworded, it says the classic UI's words. A
 * sentence that is read outside the two lines while the simple UI is in use (a command's second line in the
 * list of commands, a part's own note or tip) passes through it by the one door the folder lays
 * (`saidInUse` of src/ui/chrome/leanPlace.ts); in the classic UI no sentence passes through it. A name that
 * a person gave, between the house's marks, is said as it is: its words name no part of the window.
 *
 * A table of PHRASES, not of sentences: a name of the window is written once in the app, where it stands, and
 * no row here spells one. The words of the simple UI's own parts are handed in (they are the top line's:
 * ./leanLines.ts, which the lines' folder alone reads). Pure; read by the lines' folder alone
 * (./reworded.test.ts holds both).
 */

/** The words the table is handed: each stands for its mark in a row's `says`. */
export interface HandedWords {
  /** `$menu`: the word of the button that holds the nine menus. */
  menu: string
  /** `$name`: how a sentence names the drawing's name, whose list holds every drawing that was put away. */
  name: string
  /** `$recent`: the row of that list under which they are. */
  recent: string
  /** `$back`: the sentence of the key that brings back the drawing that last left the stage; empty where that has no key. */
  back: string
  /** `$chat`: how a sentence names the chat with an agent, which the simple UI opens as a page of its own. */
  chat: string
  /** `$properties`: the name of the page that holds what the classic UI's tab named Design holds beside the layers. */
  properties: string
  /** `$shape`: the word of the tool line's first button, which leads to the shapes; empty where no tool line stands, and the rail of tools and shapes is the way. */
  shape: string
  /** `$hand`: the Hand tool by its command's own title: it has no button on the tool line; empty where no tool line stands, and the rail's lit button names it. */
  hand: string
  /** `$enter`: the key Enter as the simple UI's own sentences write it, where it opens the name of the one pressed thing in place; empty where it opens the options, as in the classic UI. */
  enter: string
  /** The word of the tool line that opens what is pressed does in a run: what pressed shapes do, or what pressed connectors are; empty where the line holds no such word. No row says it: the foot line's row of that deed's key waits for it. */
  does: string
  /** `$look`: the name of the part that holds the look of what is pressed, which the tool line's word wears and the page Properties shows; empty where the tool line holds no such word, and the classic sentence is the true one. */
  look: string
  /** `$typing`: the clause that says a typed word adds a shape by its name, where a typed letter starts the name of a shape and the tool line stands; empty where a letter starts none or no tool line stands, and the sentence of the list's key is the true one. */
  typing: string
}

/** One rewording: what a sentence of the classic UI holds, and what stands for it, with the marks of the words that are handed in. */
interface Rewording {
  id: string
  holds: RegExp
  says: string
  /** A handed word that the row waits for though its `says` holds no mark of it. */
  needs?: keyof HandedWords
}

export const REWORDINGS: readonly Rewording[] = [
  // R8: where a drawing that left the stage is kept: the simple UI's road is the drawing's name and its row, and
  // of the one that left last, the key that brings it back. Before R2, which would send a person through "File".
  { id: 'R8', holds: /(” is closed\. Its changes are kept: )File, Recent diagrams\./g, says: '$1$name, $recent.$back' },
  { id: 'R8', holds: /\bFile, Reopen previous\./g, says: '$name, $recent.$back' },
  { id: 'R8', holds: /\bFile, Recent diagrams\b/g, says: '$name, $recent' },
  // R1: a menu named by its place in the bar: "the Edit menu", "The Factory menu".
  { id: 'R1', holds: /\b[Tt]he ([A-Z][a-z]+) menu\b/g, says: '$menu, $1' },
  // R2: a road through a menu as the house writes it, of File and of Insert alone: "File, Recent diagrams".
  { id: 'R2', holds: /(?<!, )\b(File|Insert), (?=["“]?\p{Lu})/gu, says: '$menu, $1, ' },
  // R3: the list of commands under its old name.
  { id: 'R3', holds: /\bthe palette\b/g, says: 'the list of commands' },
  // R4: a view named as a tab to open: the simple UI has places.
  { id: 'R4', holds: /\bOpen the tab “([^”]+)”/g, says: 'Go to $1' },
  // R5: an open drawing named as a tab.
  { id: 'R5', holds: /\btabs are open\b/g, says: 'drawings are open' },
  { id: 'R5', holds: /\bThere is no tab (\d+)/g, says: 'There is no open drawing $1' },
  // R6: beside "Menu, Factory" the bare "under Factory" sends a person to the wrong Factory: it is the part of Properties.
  { id: 'R6', holds: /\bare under Factory, with nothing selected\b/g, says: 'are in Properties, under Factory, with nothing selected' },
  // R7: in the simple UI the mode gives back panels that were closed: no window is back.
  { id: 'R7', holds: /( has ended): the windows are back\./g, says: '$1.' },
  // R9: a view that has put no panel at the right: the classic UI names the tab that stands for it, and the simple UI has no tabs.
  { id: 'R9', holds: /\bDesign is the ([^.]+) view’s panel\./g, says: '$1 has no panel of its own.' },
  // R10: the chat with an agent named as a tab of the side panel: the simple UI opens it as a page, and has no tab named Design for a second press to go back to.
  { id: 'R10', holds: /\bthe Agent tab\b/g, says: '$chat' },
  { id: 'R10', holds: /\bAgain for Design\b/g, says: 'Again puts it away' },
  // R11: the tab named Design: what it holds beside the layers is the page of the drawing's and a shape's properties, which the place line's list brings.
  { id: 'R11', holds: /\bthe Design tab\b/g, says: '$properties' },
  // R12: a view's own tab of the side panel: the simple UI shows it as a page under a head that says the view's name, and a thing is on a page.
  { id: 'R12', holds: /\bIn the ([A-Z][a-z]+) tab\b/g, says: 'On the page “$1”' },
  { id: 'R12', holds: /\bin the ([A-Z][a-z]+) tab\b/g, says: 'on the page “$1”' },
  { id: 'R12', holds: /\bthe ([A-Z][a-z]+) tab\b/g, says: 'the page “$1”' },
  // R13: the shapes named by the rail at the left: where the tool line stands its first button leads to them, in the status bar's two hints and in the clause of Build's card of an empty drawing, which stands over the tool line.
  { id: 'R13', holds: /\bPick other shapes from the rail on the left\./g, says: 'Pick other shapes from “$shape”.' },
  { id: 'R13', holds: /\bor pick a part on the left\./g, says: 'or pick one from “$shape”.' },
  { id: 'R13', holds: /\b([Pp])ick a part on the left, or\b/g, says: '$1ick one from “$shape” under the drawing, or' },
  // Of R13 too: what the distraction-free build leaves, as its command's second line says it: the simple UI has no rail at the left and no status bar, and two lines under the stage. The row waits for no word of the tool line: the list of commands says it while the interface is hidden too, when that line is not drawn.
  { id: 'R13', holds: /, the shapes on the left and the status bar stay\b/g, says: ' and the two lines under it stay' },
  // Of R13 too: what the Library's two words say that they group, where no left bar stands. Where no tool line stands the rail is back and the classic sentence is the true one, so the row waits for the word of that line's first button.
  { id: 'R13', holds: /, in the Library and on the left bar\./g, says: ' in the Library.', needs: 'shape' },
  // R14: a sentence that taught the list's key alone, or named no tool: the button is said before the key; and the Hand, which the tool line gives no button, is named with its way back, as the Connect tool's sentence ends.
  // Where a typed letter starts the name of a shape, typing is the way and no key is said: the row stands before the one of the button and the key, which then finds nothing to turn.
  { id: 'R14', holds: /\bPress \S+ to add a shape by its name\b/g, says: '$typing' },
  { id: 'R14', holds: /\bPress (\S+) to add a shape by its name\b/g, says: 'Press “$shape” or $1 to add a shape by its name' },
  { id: 'R14', holds: /^(\S+) adds the next shape, joined to this one\./, says: '“$shape” or $1 adds the next shape, joined to this one.' },
  { id: 'R14', holds: /^Drag to pan([.,] (?:\S+-drag to orbit, )?[^.]+ to zoom\.)$/, says: '$hand: drag to pan$1 Esc goes back to selecting.' },
  // R15: where Enter opens the name of the one pressed thing in place, a sentence that taught the key for the options teaches it for the name (a connector's is its label, a text's its words), Build's sentence leads with it, and the rename's chord, which would say the same deed a second time, is not said. After R14, whose sentence it leads.
  { id: 'R15', holds: /\b([Pp])ress Enter for its options\. \S+ labels it\./g, says: '$1ress $enter for its label.' },
  // A double press on a shape opens its options there too: only the key changes what it opens.
  { id: 'R15', holds: /\bDouble-click or press Enter for its options(?:, \S+ to rename it)?/g, says: 'Double-click for its options, press $enter for its name' },
  { id: 'R15', holds: /\b([Pp])ress Enter for its options(?:, \S+ to rename it)?/g, says: '$1ress $enter for its name' },
  { id: 'R15', holds: /\bDouble-click(?: or press \S+)? to type in it, Enter for its options\b/g, says: 'Double-click or press $enter to type in it' },
  // A sticky note: its double click edits it as Markdown, and the key types in it as the rename's chord did.
  { id: 'R15', holds: /\bDouble-click to edit it as Markdown(?:, \S+ to type in it)?, Enter for its options\b/g, says: 'Double-click to edit it as Markdown, press $enter to type in it' },
  { id: 'R15', holds: /^Enter opens its options\.(.*?) \S+ labels it\.$/, says: '$enter opens its label.$1' },
  { id: 'R15', holds: /^(.+?) Enter opens its options\.(?= |$)/, says: '$enter opens its name. $1' },
  { id: 'R15', holds: /\bEnter opens its options\./g, says: '$enter opens its name.' },
  // Of R15 too, outside the two lines: what a double press does, as the sheet of keys says it (which has no row of the key there: the row says it), and the stage's sentence for a screen reader.
  { id: 'R15', holds: /\bOpens its options\b/g, says: "Opens a shape's options, and a connector's label in place as $enter does" },
  { id: 'R15', holds: /\bEnter for a shape's options, \S+ to rename it\b/g, says: "$enter for a shape's name" },
  // R16: the look of what is pressed, by the bar over the selection or by the chip on it: the simple UI's tool line holds a word for it, and the part that holds the look has one name, on the tool line and in Properties.
  { id: 'R16', holds: /\bfrom the toolbar\b/g, says: 'from “$look”' },
  { id: 'R16', holds: /\bthe chip on the bar\b/g, says: '“$look”' },
]

/** What a row says, with the words that were handed in at their marks. */
function filled(says: string, { menu, name, recent, back, chat, properties, shape, hand, enter, look, typing }: HandedWords): string {
  return says
    .replace('$menu', menu)
    .replace('$name', name)
    .replace('$recent', recent)
    .replace('$back', back === '' ? '' : ` ${back}`)
    .replace('$chat', chat)
    .replace('$properties', properties)
    .replace('$shape', shape)
    .replace('$hand', hand)
    .replace('$enter', enter)
    .replace('$look', look)
    .replace('$typing', typing)
}

/** The words that are handed in empty where the classic sentence is the true one: a row that says one of them waits for it. */
const MAY_BE_EMPTY = ['shape', 'hand', 'enter', 'look', 'typing'] as const satisfies readonly (keyof HandedWords)[]

/** Whether a row waits for a word that was handed in empty: where no tool line stands, where Enter opens the options, where the tool line holds no word of the look, or where a typed letter starts no name, the sentence is true without the row, and the row is passed over. */
const waitsForItsWord = ({ says, needs }: Rewording, words: HandedWords): boolean => (needs !== undefined && words[needs] === '') || MAY_BE_EMPTY.some((word) => words[word] === '' && says.includes(`$${word}`))

/**
 * Behind each row's pattern: what the row found does not end inside a name. A sentence lays a name between a
 * pair of curly marks that no mark of the name's own closes (`saidName` of src/drop/words.ts), so inside a
 * name the next mark is the closing one.
 */
const NOT_IN_A_NAME = '(?![^“”]*”)'

/** The rows as a sentence is asked them. */
const ASKED: readonly Rewording[] = REWORDINGS.map((row) => ({ ...row, holds: new RegExp(`(?:${row.holds.source})${NOT_IN_A_NAME}`, row.holds.flags) }))

/** A sentence of the classic UI as the simple UI says it. */
export function reworded(sentence: string, words: HandedWords): string {
  return ASKED.reduce((said, row) => (waitsForItsWord(row, words) ? said : said.replace(row.holds, filled(row.says, words))), sentence)
}

/**
 * Of the foot line's sentence alone: what a chip of the place line says is not said a second time at the
 * sentence's head, nor at its end the key of what a word of the tool line opens, even where that key is the
 * whole sentence and the foot then says nothing; what the sentence teaches stays ("Press Esc or
 * Shift+Option+Q to show everything.", "Press Esc to go back.").
 */
export const FOOT_REWORDINGS: readonly Rewording[] = [
  // F1: "Showing only 30 of 42 shapes. " before how to show everything: the chip of shapes that are not shown says it.
  { id: 'F1', holds: /^Showing only \d+ of \d+ shapes?\. /, says: '' },
  // F2: "Inside Review agent. " before how to go back: the chip of the diagram inside says it.
  { id: 'F2', holds: /^Inside\b.*?[.!?…] (?=(?:Press Esc|Double-click anywhere to add a box, or press Esc) to go back\.$)/i, says: '' },
  // F3: "Shift+Q edits what it does in a run." as the foot's whole sentence, of several pressed things, or after another sentence, at the foot's end or before the key that labels a connector: where the tool line holds the word that opens what is pressed does in a run, the word says it, and a hint is not said twice in one sight.
  { id: 'F3', holds: /(?:^|(?<=[.!?…]) )\S+ edits what it does in a run\.(?=$| \S+ labels it\.$)/, says: '', needs: 'does' },
]

/** The foot line's sentence, and what its facts say at a rest of the pointer, as the simple UI says them. */
export function rewordedFoot(sentence: string, words: HandedWords): string {
  const said = FOOT_REWORDINGS.reduce((now, row) => (waitsForItsWord(row, words) ? now : now.replace(row.holds, row.says)), sentence)
  // What the head left begins the sentence.
  return reworded(said.charAt(0).toUpperCase() + said.slice(1), words)
}

/**
 * The words that name a part of the classic shell, and for each whether the simple UI still shows that part,
 * with the step of its plan that takes it. A sentence that names a part
 * which still stands is let through as it is.
 */
export const PARTS: readonly { part: string; named: RegExp; shown: boolean; until?: string }[] = [
  { part: 'a menu of the menu bar, by its place', named: /\b[Tt]he [A-Z][a-z]+ menu\b|\bFile menu, |(?<!, )\b(File|Insert), ["“]?\p{Lu}/u, shown: false },
  { part: 'the menu bar', named: /\bthe menu bar\b/, shown: false },
  { part: 'the status bar', named: /\bthe status bar\b/, shown: false },
  { part: 'the list of commands, as “the palette”', named: /\bthe palette\b/, shown: false },
  { part: 'a view or an open drawing, as a tab', named: /\bOpen the tab “|\btabs are open\b|\bThere is no tab \d/, shown: false },
  { part: 'the windows the distraction-free build brings back', named: /: the windows are back\./, shown: false },
  { part: 'the rail of tools and shapes', named: /\bthe rail\b|\bon the left\b|\bdrag a shape in from the left\b/, shown: false },
  { part: 'the bar over a selection', named: /\b[Tt]he toolbar\b|\b[Tt]he bar over the selection\b|\bon the bar\b/, shown: false },
  { part: 'the side panel', named: /\bthe side panel\b/, shown: true, until: 'it comes when it is asked for' },
  { part: 'a tab of the side panel', named: /\bthe [A-Z][a-z]+ tab\b|\bAgain for Design\b/, shown: false },
  { part: 'what a view lays under the drawing', named: /\bunder the drawing\b/, shown: true, until: 'it comes when it is asked for' },
  { part: 'a view’s card', named: /\bthe card\b/, shown: true, until: 'step 9' },
]

/**
 * What is let through though it names a part that the simple UI does not show, sentence by sentence, each by
 * words of its own and with its reason: none of them is said as a hint or a message while the simple UI is in use.
 * (A lesson's sentences are walked like any other, and the one that no row changes is let through by name: a
 * lesson runs in the classic UI.)
 */
export const LET_THROUGH: readonly { holds: RegExp; why: string }[] = [
  { holds: /\(what the status bar shows\)/, why: 'written for an agent, of a request it sent' },
  { holds: /one sentence for the status bar, /, why: 'written for an agent that writes a view: the contract’s own name of the line' },
  { holds: /name: 'the (menu|status) bar', selector:/, why: 'the round’s own name of a part, said only where that part has nothing to use: the top and the foot of the window always have' },
  { holds: /^export const NOW_CLASSIC = /, why: 'said in the classic UI alone, as it comes into use' },
  { holds: /title: 'Open the menu bar'/, why: 'a command’s title: no name of today’s is changed, and the list of commands is the classic UI’s, whole' },
  { holds: /The library, the last button of the rail, searches/, why: 'said in a panel of the rail alone: it is read only where the rail stands' },
  { holds: /^const FROM_THE_LEFT = /, why: 'the last clause of the six lines of an empty plain diagram: they are said only where the rail stands, in the classic UI and where a line of the simple UI failed' },
  { holds: /“\{title:help\.palette\}” on the left, then type/, why: 'a lesson’s step: a lesson runs in the classic UI, where that button stands on the left' },
  { holds: /'Or pick' : 'Pick'\} a part on the left, or/, why: 'the start card’s clause as the code puts it together: the sentence it makes passes through the table where it is said' },
  { holds: /^export const SHIFT_SAYS = /, why: 'said at the foot of the chooser that the chip on the bar opens: it is read only where the bar stands' },
  { holds: /^export const BAR_HIDDEN = /, why: 'said where nothing holds the door of the chooser: in the simple UI the words of what is pressed hold it, so it is said there only while the interface is hidden or the bar is back' },
  { holds: /name: '6 sign on the bar'/, why: 'the name of a fault in the table that the browser test of the stage’s room walks: no person reads it in the app' },
]
