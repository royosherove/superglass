import { selectedEdges, selectedNodes } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import type { IconMode, LabelMode, NodeItem, ShapeFont } from '../../model/types'
// Why a command rests with nothing selected is one sentence of the app: read where a command of the bar's says it,
// and for a command that takes a connector too, where the commands of an explanation say it.
import { SELECT_FIRST as SELECT_ANY_FIRST } from '../explain/words'
import { SELECT_FIRST } from '../moveInto/words'
import { LOOKS_ASKED } from '../../look/kept'
import { CODE_INKS } from '../../look/labelInks'
import { useDoc } from '../../store/docStore'
import { drawingLook, layDrawingLook } from './drawingLook'
import { clearLabelModes, drawingHasIcons, inksByKind, layFont, layIconMode, layInksByKind, layLabelMode, layOneInk, layPrompt, selectedFontTakers, selectedIcons, selectedInksHolders, selectedMonoWords, selectedPromptHolders, selectedZones, shapesWithOwnLabel, terminalPrompt, toggleZoneTitleTab, zoneTitlesOnTab } from './edits'
import { INKS_HINTS, INKS_TITLES, LABEL_HINTS, LABELS_AS_DRAWING, labelTitle, LOOK_HINTS, lookTitle, NO_LABEL_OF_ITS_OWN, NO_MONO_WORDS, NO_ZONE_SELECTED, PROMPT_HINTS, promptTitle, ZONE_TITLE_HINT, ZONE_TITLE_ON_TAB } from './words'

/**
 * "Monospace font" and "Usual font", in the list of commands (Mod+K): the name or the words of every selected
 * shape and the labels of the selected connectors in the app's monospace font, where every character is as wide
 * as the next, for a title, a frame of box characters or a block of code; and back. Each is one undo step, in
 * both interfaces; no key of their own.
 *
 * "Prompt: $" and "Prompt: None", beside them: the first line of each selected text or note in the monospace
 * font always begins with the sign of a Terminal, whatever is typed over it; and no longer, with the sign taken
 * off that line. None is offered for every shape whose style says a prompt, whatever its font. One undo step each.
 *
 * "Colours: By kind" and "Colours: One", beside them: the words of each selected text or note in the monospace
 * font in the inks of its kind, and in one colour again. A Code block gets each comment, each quoted text and
 * each number in an ink of its own; a Terminal and every other shape get the lines of a shell, each command in
 * the colour of the text with its sign in an accent ink and each answer in a softer ink. One is offered for
 * every shape whose style says inks, whatever its font. One undo step each.
 *
 * "Icons in one colour" and "Icons as made", beside them: the selected shapes that are drawn as an icon (a tile
 * of a shape theme, a maker's picture, a picture of one's own) with their sign in one ink on the shape's own
 * fill, and back; and each with ", whole drawing" for every icon of every diagram of the drawing. "Icons as
 * outlines", with them: the same shapes as a see-through tile with its edge and its sign in one ink.
 *
 * "Drawing look: Dark", "Drawing look: Neon" and "Drawing look: As drawn": every diagram of the drawing in dark
 * colours, in neon colours, and with the look taken off again (every colour that the look turned and nobody
 * changed since comes back). Always offered: the same row pressed
 * again takes in what was added since.
 *
 * "Label: Face the camera", "Label: Lie flat" and "Label: As the drawing has it": the name of each selected
 * shape floats and faces the reader, or lies on its shape, whatever the setting Labels says for the rest of the
 * drawing; and follows that setting again. "Labels: As the drawing has them, whole drawing" gives every shape of
 * every diagram back to the setting. Each is one undo step, in both interfaces; no key of their own.
 */

/** Why the two rows of the font rest where bands of a Sankey alone are selected: a band is drawn as no line. */
const NO_FONT_TAKER_SELECTED = 'A band of a Sankey bears no label'

function fontCommand(id: string, title: string, hint: string, keywords: string, font: ShapeFont | undefined): CommandDef {
  return {
    id: `look.font.${id}`,
    title,
    group: 'Style',
    keywords,
    run: () => layFont(font),
    enabled: () => selectedFontTakers().length > 0,
    checked: () => {
      const takers = selectedFontTakers()
      return takers.length > 0 && takers.every((item) => item.style.font === font)
    },
    meta: { hint, unavailable: () => (selectedNodes().length + selectedEdges().length === 0 ? SELECT_ANY_FIRST : NO_FONT_TAKER_SELECTED) },
  }
}

export function fontCommands(): CommandDef[] {
  return [
    fontCommand('mono', 'Monospace font', 'Every character as wide as the next: columns line up', 'mono monospaced typewriter fixed width code box characters ascii', 'mono'),
    // Found by the font's own words too, so that the two rows stand together under "mono": one sets, one takes back.
    fontCommand('usual', 'Usual font', 'The font every other shape is written in', 'mono monospace monospaced typewriter off back normal default proportional plain', undefined),
    ...promptRows(),
    ...inksRows(),
  ]
}

/** Why a row that waits for a text or a note in the monospace font rests. */
const monoWordsAwaited = (): string => (selectedNodes().length === 0 ? SELECT_FIRST : NO_MONO_WORDS)

/** True where there are shapes and the style of every one says this value under the word, or with none says no such word. */
const allSay = (nodes: readonly NodeItem[], word: 'prompt' | 'inks', value: string | undefined): boolean => nodes.length > 0 && nodes.every((node) => node.style[word] === value)

const PROMPT_KEYWORDS = 'sign dollar'

/** The two rows of the prompt: the one that holds for every shape they are for is ticked. */
function promptRows(): CommandDef[] {
  const sign = terminalPrompt()
  return [
    {
      id: 'look.prompt.sign',
      title: promptTitle(sign),
      group: 'Style',
      keywords: PROMPT_KEYWORDS,
      run: () => layPrompt(sign),
      enabled: () => selectedMonoWords().length > 0,
      checked: () => allSay(selectedMonoWords(), 'prompt', sign),
      meta: { hint: PROMPT_HINTS.sign(sign), unavailable: monoWordsAwaited },
    },
    {
      id: 'look.prompt.none',
      title: promptTitle(undefined),
      group: 'Style',
      keywords: `${PROMPT_KEYWORDS} off remove take`,
      run: () => layPrompt(undefined),
      enabled: () => selectedPromptHolders().length > 0,
      checked: () => allSay(selectedPromptHolders(), 'prompt', undefined),
      meta: { hint: PROMPT_HINTS.none, unavailable: monoWordsAwaited },
    },
  ]
}

const INKS_KEYWORDS = 'inks ink syntax'

/** True where there are shapes and each says the inks of its kind. */
const inksAreByKind = (nodes: readonly NodeItem[]): boolean => nodes.length > 0 && nodes.every((node) => node.style.inks === inksByKind(node))

/** The second line of the row By kind: the rule of code while every shape that the row is for gets it, else the rule of a shell. */
const byKindHint = (): string => {
  const nodes = selectedMonoWords()
  return nodes.length > 0 && nodes.every((node) => inksByKind(node) === CODE_INKS) ? INKS_HINTS.byKindOfCode : INKS_HINTS.byKind
}

/** The two rows of the colours of a label: the one that holds for every shape they are for is ticked. */
function inksRows(): CommandDef[] {
  return [
    {
      id: 'look.inks.shell',
      title: INKS_TITLES.byKind,
      group: 'Style',
      keywords: INKS_KEYWORDS,
      run: layInksByKind,
      enabled: () => selectedMonoWords().length > 0,
      checked: () => inksAreByKind(selectedMonoWords()),
      meta: { hint: byKindHint, unavailable: monoWordsAwaited },
    },
    {
      id: 'look.inks.none',
      title: INKS_TITLES.one,
      group: 'Style',
      keywords: `${INKS_KEYWORDS} off single`,
      run: layOneInk,
      enabled: () => selectedInksHolders().length > 0,
      checked: () => allSay(selectedInksHolders(), 'inks', undefined),
      meta: { hint: INKS_HINTS.one, unavailable: monoWordsAwaited },
    },
  ]
}

const NO_ICON_SELECTED = 'Select a shape that is drawn as an icon first'
const NO_ICON_DRAWN = 'This drawing has no shape that is drawn as an icon'

/** One way of drawing icons, as two rows: for the selected icons, and for every icon of the drawing. */
function iconRows(id: string, title: string, hint: string, keywords: string, mode: IconMode | undefined): CommandDef[] {
  const drawnSo = (icons: readonly NodeItem[]): boolean => icons.length > 0 && icons.every((node) => node.style.iconMode === mode)
  return [
    {
      id: `look.icons.${id}`,
      title,
      group: 'Style',
      keywords,
      run: () => layIconMode(mode, false),
      enabled: () => selectedIcons().length > 0,
      checked: () => drawnSo(selectedIcons()),
      meta: { hint, unavailable: () => (selectedNodes().length === 0 ? SELECT_FIRST : NO_ICON_SELECTED) },
    },
    {
      id: `look.icons.${id}.all`,
      title: `${title}, whole drawing`,
      group: 'Style',
      keywords: `${keywords} every all everywhere`,
      run: () => layIconMode(mode, true),
      enabled: drawingHasIcons,
      meta: { hint: 'Every icon, in the diagrams inside shapes too', unavailable: NO_ICON_DRAWN },
    },
  ]
}

export function iconCommands(): CommandDef[] {
  return [
    ...iconRows('mono', 'Icons in one colour', 'One ink for the sign; each tile keeps its own fill', 'icons icon tiles tile aws mono monochrome single ink color', 'mono'),
    ...iconRows('outline', 'Icons as outlines', 'A see-through tile with its edge and its sign in one ink', 'icons icon tiles tile aws outline outlines outlined glass see-through', 'outline'),
    // Found by the same words, so that the rows stand together under "icons": two set, one takes back.
    ...iconRows('made', 'Icons as made', 'The colours each picture was made in', 'icons icon tiles tile aws mono monochrome off back original own colours color', undefined),
  ]
}

const LABEL_KEYWORDS = 'name names text billboard float floating upright tag own shape'

/** One way of showing the name of the selected shapes, as a row: ticked while every one of them is shown so. */
function labelRow(id: string, mode: LabelMode | undefined, hint: string): CommandDef {
  return {
    id: `look.label.${id}`,
    title: labelTitle(mode),
    group: 'Style',
    keywords: LABEL_KEYWORDS,
    run: () => layLabelMode(mode),
    enabled: () => selectedNodes().length > 0,
    checked: () => selectedNodes().length > 0 && selectedNodes().every((node) => node.style.labelMode === mode),
    meta: { hint, unavailable: SELECT_FIRST },
  }
}

/**
 * "Zone title on a tab": the title of each selected zone on a small plate in its corner. Ticked while every
 * selected zone has it; picked then, it takes the plate off them all. One undo step, in the list alone.
 */
function zoneTitleRow(): CommandDef {
  return {
    id: 'look.zoneTitle.tab',
    title: ZONE_TITLE_ON_TAB,
    group: 'Style',
    keywords: 'zone title tab name plate corner boundary',
    run: toggleZoneTitleTab,
    enabled: () => selectedZones().length > 0,
    checked: zoneTitlesOnTab,
    meta: { hint: ZONE_TITLE_HINT, unavailable: () => (selectedNodes().length === 0 ? SELECT_FIRST : NO_ZONE_SELECTED) },
  }
}

export function labelCommands(): CommandDef[] {
  return [
    labelRow('billboard', 'billboard', LABEL_HINTS.billboard),
    labelRow('flat', 'flat', LABEL_HINTS.flat),
    labelRow('drawing', undefined, LABEL_HINTS.drawing),
    {
      id: 'look.label.drawing.all',
      title: LABELS_AS_DRAWING,
      group: 'Style',
      keywords: `${LABEL_KEYWORDS} every all everywhere`,
      run: clearLabelModes,
      enabled: () => shapesWithOwnLabel(useDoc.getState().doc) > 0,
      meta: { hint: LABEL_HINTS.everywhere, unavailable: NO_LABEL_OF_ITS_OWN },
    },
    zoneTitleRow(),
  ]
}

/** One row for each look, and one for the drawing as it was drawn; the row of the look that the drawing is in is ticked. */
export function drawingLookCommands(): CommandDef[] {
  return LOOKS_ASKED.map((look) => ({
    id: `look.drawing.${look}`,
    title: lookTitle(look),
    group: 'Style',
    keywords: 'whole night black restyle recolour recolor',
    run: () => layDrawingLook(look),
    checked: () => drawingLook() === look,
    meta: { hint: LOOK_HINTS[look] },
  }))
}
