import { shapeThemes } from '../../art/registry'
import { keyHint } from '../../commands/context'
import { ICON_SET } from '../../commands/defs/themeWords'
import { madeAutomatic, turned } from '../../look/palette'
import type { LookAsked } from '../../look/palette'
import { leftToTheme, SUITS_A_DARK_CANVAS } from '../../look/words'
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
 * press of a row of the list of commands and of the line in Settings. "As drawn" brings back the canvas, the
 * fills and the washes that still are what the look wrote, and makes the bright borders and connector colours
 * of Neon automatic. A colour of a person's own that a look took as automatic stays automatic: the message of
 * the look counts those, and the message of "As drawn" counts what came back apart from what is automatic.
 */
export function layDrawingLook(look: LookAsked): void {
  const before = useDoc.getState().doc
  const count = useDoc.getState().setDrawingLook(look)
  const after = useDoc.getState().doc
  const suiting = shapeThemes().find((theme) => theme.id === SUITS_A_DARK_CANVAS)
  say(
    lookSays({
      look,
      colours: look === 'none' ? count.fills + count.washes : turned(count),
      automatic: look === 'none' ? count.lines + count.inks : madeAutomatic(count),
      canvas: after.settings.background !== before.settings.background,
      leftToIconSet: suiting ? leftToTheme(count, shapeThemeOf(after)) : 0,
      suitingRow: `${ICON_SET}: ${suiting?.name}`,
      undoKey: keyHint('edit.undo'),
    }),
  )
}
