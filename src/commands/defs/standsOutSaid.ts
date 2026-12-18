import { useUI } from '../../store/uiStore'
import { untoast } from '../context'
import { shortcutLabel } from '../registry'

/**
 * What a view says while it makes some shapes and connectors stand out and the rest of the drawing faint
 * (`UIState.standOut`): its sentence, with the key that ends the view after it, for as long as the view is on.
 * One way for every such view, so that none leaves a faint drawing with nothing that says how to leave.
 */

/** What follows the sentence while the rest of the drawing is faint: the key that ends it, as the registry has it. */
export const endsBy = (): string => ` ${shortcutLabel('tool.cancel')} shows everything again.`

/**
 * Says a sentence of what stands out now, with the key that ends it. It says a state, so it stays for as long
 * as the state lasts, whatever its reading time, and is taken back when that is over: by Escape, by another
 * drawing or by another set. Call it after the set is laid.
 */
export function sayWhileItStandsOut(sentence: string): void {
  const said = sentence + endsBy()
  const shown = useUI.getState().standOut
  useUI.getState().toast(said, 'info', { stays: true })
  const stop = useUI.subscribe(({ standOut }) => {
    if (standOut === shown) return
    stop()
    untoast(said)
  })
}
