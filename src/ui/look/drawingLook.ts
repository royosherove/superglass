import { shapeThemes } from '../../art/registry'
import { keyHint } from '../../commands/context'
import { ICON_SET } from '../../commands/defs/themeWords'
import { madeAutomatic, turned } from '../../look/palette'
import type { LookAsked } from '../../look/palette'
import { leftToTheme, SUITS_A_DARK_CANVAS } from '../../look/words'
import { documentBackground } from '../../model/backgroundOf'
import { shapeThemeOf } from '../../model/themes'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { lookSays } from './words'

/** The message of the latest press, while it may still be on screen. */
let said: number | null = null

/** A look is tried several times in a row, so each message takes the place of the one before. */
function say(message: string): void {
  const ui = useUI.getState()
  if (said !== null) ui.dismissToast(said)
  ui.toast(message)
  said = useUI.getState().toasts.at(-1)?.id ?? null
}

/** The look that the drawing is in, as its file keeps it. */
export function drawingLook(): LookAsked {
  return useDoc.getState().doc.settings.palette ?? 'none'
}

/**
 * Turns the whole drawing to a look, or takes the look off again, as ONE undo step, and says what it did: the
 * press of a row of the list of commands and of the line in Settings. The message of a look counts the colours
 * of a person's own that it made automatic; "As drawn" brings back every colour that the look turned and
 * nobody changed since, and its message counts them.
 */
export function layDrawingLook(look: LookAsked): void {
  const before = useDoc.getState().doc
  const count = useDoc.getState().setDrawingLook(look)
  const after = useDoc.getState().doc
  const suiting = shapeThemes().find((theme) => theme.id === SUITS_A_DARK_CANVAS)
  say(
    lookSays({
      look,
      colours: turned(count),
      automatic: look === 'none' ? 0 : madeAutomatic(count),
      canvas: documentBackground(after) !== documentBackground(before),
      leftToIconSet: suiting ? leftToTheme(count, shapeThemeOf(after)) : 0,
      suitingRow: `${ICON_SET}: ${suiting?.name}`,
      undoKey: keyHint('edit.undo'),
    }),
  )
}
