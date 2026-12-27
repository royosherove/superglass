import { selectedNodes } from '../../commands/context'
import { whyNoShapeChanges } from '../../commands/defs/style'
import type { CommandDef } from '../../commands/meta'
import { backgroundOf } from '../../model/backgroundOf'
import { PALETTE } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
// Why a command rests with nothing selected is one sentence of the app: read where a command of the bar's says it.
import { saidInUse } from '../chrome/leanPlace'
import { SELECT_FIRST } from '../moveInto/words'
import { chooserDoor } from './door'
import { isPicture, pairOf, ruleOf } from './pair'
import type { Pair, RowState } from './pair'
import { ALREADY_AS_DRAWN, AS_DRAWN_KEYWORDS, AS_DRAWN_TITLE, AUTO, BAR_HIDDEN, CHOOSER_KEYWORDS, CHOOSER_TITLE, NO_ICON, NOTHING_WRITTEN, TEXT_KEYWORDS, textTitle } from './words'
import { paintAsDrawn, patchByRule } from './write'

/**
 * A shape's two colours by keys, in the list of commands. "Text colour: White" and its like colour what is
 * written or drawn ON the selected shapes: a command writes what the chooser's row "Text" writes, to the shapes
 * that have that row, as one undo step, and never colours a name that stands under a shape. "Background and
 * text colours…" opens the chooser itself with the keyboard in it. "Colours as drawn" does what the chooser's
 * button "As drawn" does. In both interfaces; no key of their own.
 */

/** The pair of what is selected, as the chip on the bar shows it. */
const pairNow = (): Pair => pairOf(selectedNodes(), backgroundOf(useDoc.getState().doc), useDoc.getState().doc.settings.palette)

/** The row "Text" of what is selected; undefined where nothing is written or drawn on a selected shape. */
function textRow(): RowState | undefined {
  return pairNow().rows.find((row) => row.row === 'text')
}

function textCommand(id: string, name: string, colour: string, swatch?: string): CommandDef {
  return {
    id: `style.text.${id}`,
    title: textTitle(name),
    group: 'Style',
    keywords: `${TEXT_KEYWORDS} ${id}`,
    run: () => {
      const row = textRow()
      if (row) patchByRule(row.ids, ruleOf('text', colour))
    },
    enabled: () => textRow() !== undefined,
    checked: () => {
      const row = textRow()
      return row !== undefined && !row.unchosen && row.value === colour.toLowerCase()
    },
    meta: { swatch, unavailable: () => (selectedNodes().length === 0 ? SELECT_FIRST : saidInUse(NOTHING_WRITTEN)) },
  }
}

/** The id of "Background and text colours…", beside the other commands of a selected shape (`shape.turnInto`, `shape.putIn`). */
export const CHOOSER = 'shape.colours'

/**
 * Why the chooser cannot open: no selected shape may be changed (the app's own sentence for each such case), or
 * the bar that holds the chip is not on the screen.
 */
function noChooser(): string {
  return whyNoShapeChanges() ?? BAR_HIDDEN
}

function chooserCommand(): CommandDef {
  return {
    id: CHOOSER,
    title: CHOOSER_TITLE,
    group: 'Style',
    keywords: CHOOSER_KEYWORDS,
    run: () => chooserDoor()?.(),
    enabled: () => chooserDoor() !== null,
    meta: { unavailable: noChooser },
  }
}

/** The id of "Colours as drawn". */
export const AS_DRAWN_COMMAND = 'shape.coloursAsDrawn'

/** Why no selected shape gets colours back: nothing is selected, none is an icon with a mark, or every such icon wears the ones it was drawn in. */
function whyNotAsDrawn(): string {
  const selected = selectedNodes()
  if (selected.length === 0) return SELECT_FIRST
  return selected.some(isPicture) ? ALREADY_AS_DRAWN : NO_ICON
}

function asDrawnCommand(): CommandDef {
  return {
    id: AS_DRAWN_COMMAND,
    title: AS_DRAWN_TITLE,
    group: 'Style',
    keywords: AS_DRAWN_KEYWORDS,
    run: () => paintAsDrawn(pairNow().repainted?.ids ?? []),
    enabled: () => pairNow().repainted !== undefined,
    meta: { unavailable: whyNotAsDrawn },
  }
}

/** "Background and text colours…", "Colours as drawn", "Text colour: Auto" and one command for each colour of the palette. */
export function shapeColourCommands(): CommandDef[] {
  return [chooserCommand(), asDrawnCommand(), textCommand('auto', AUTO, 'auto'), ...PALETTE.map((swatch) => textCommand(swatch.id, swatch.name, swatch.color, swatch.color))]
}
