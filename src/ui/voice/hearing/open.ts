import { HEARS_PART_ID } from '../../settings/hearsWords'
import { openSettingsAt } from '../../settings/openAt'

/**
 * The one door to "How the app hears": the list of commands, the sign's button, the button under the box. It
 * opens Settings at that part: the tab "Agent" shows, the part's line is open and stands at the top.
 */
export function openHearing(): void {
  openSettingsAt(HEARS_PART_ID)
}
