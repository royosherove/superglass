import { selectedNodes } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import type { IconMode, NodeItem, ShapeFont } from '../../model/types'
// Why a command rests with nothing selected is one sentence of the app: read where a command of the bar's says it.
import { SELECT_FIRST } from '../moveInto/words'
import { LOOKS_ASKED } from '../../look/kept'
import { drawingLook, layDrawingLook } from './drawingLook'
import { drawingHasIcons, layFont, layIconMode, selectedIcons, selectedWords } from './edits'
import { LOOK_HINTS, lookTitle } from './words'

/**
 * "Monospace font" and "Usual font", in the list of commands (Mod+K): the words of the selected text shapes and
 * notes in the app's monospace font, where every character is as wide as the next, for a title, a frame of box
 * characters or a block of code; and back. Each is one undo step, in both interfaces; no key of their own.
 *
 * "Icons in one colour" and "Icons as made", beside them: the selected shapes that are drawn as an icon (a tile
 * of a shape theme, a maker's picture, a picture of one's own) with their sign in one ink on the shape's own
 * fill, and back; and each with ", whole drawing" for every icon of every diagram of the drawing.
 *
 * "Drawing look: Dark", "Drawing look: Neon" and "Drawing look: As drawn": every diagram of the drawing in dark
 * colours, in neon colours, and with the look taken off again (the canvas and the stock colours come back; a
 * colour of a person's own that a look made automatic stays automatic). Always offered: the same row pressed
 * again takes in what was added since.
 */

const NO_WORDS_SELECTED = 'Select a text or a note first'

function fontCommand(id: string, title: string, hint: string, keywords: string, font: ShapeFont | undefined): CommandDef {
  return {
    id: `look.font.${id}`,
    title,
    group: 'Style',
    keywords,
    run: () => layFont(font),
    enabled: () => selectedWords().length > 0,
    checked: () => selectedWords().length > 0 && selectedWords().every((node) => node.style.font === font),
    meta: { hint, unavailable: () => (selectedNodes().length === 0 ? SELECT_FIRST : NO_WORDS_SELECTED) },
  }
}

export function fontCommands(): CommandDef[] {
  return [
    fontCommand('mono', 'Monospace font', 'Every character as wide as the next: columns line up', 'mono monospaced typewriter fixed width code box characters ascii', 'mono'),
    // Found by the font's own words too, so that the two rows stand together under "mono": one sets, one takes back.
    fontCommand('usual', 'Usual font', 'The font every other shape is written in', 'mono monospace monospaced typewriter off back normal default proportional plain', undefined),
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
    // Found by the same words, so that the rows stand together under "icons": one sets, one takes back.
    ...iconRows('made', 'Icons as made', 'The colours each picture was made in', 'icons icon tiles tile aws mono monochrome off back original own colours color', undefined),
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
