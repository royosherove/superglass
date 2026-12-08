import { useUI } from '../../../store/uiStore'

/** The one door to "How the app hears": the list of commands, the sign's button, the button under the box. */
export function openHearing(): void {
  useUI.getState().openDialog('hearing')
}
