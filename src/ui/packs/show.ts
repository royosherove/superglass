import type { Pack } from '../../extend/packs/client'
import { shapeGrouping } from '../../store/shapeGrouping'
import { useUI } from '../../store/uiStore'
import { railAway } from '../chrome/leanStands'
import { laidPacks } from '../myShapes/packsLaid'
import { openMyShapesAt } from '../myShapes/shownPack'
import { openLibraryAt } from '../rail/libraryOpen'

/**
 * Where a pack of the workspace is shown to a person who asked to see it, and what the press is called: the one
 * place that says both. A pack whose shapes stand as a section of the Library is shown there, where its shapes
 * are dragged onto the drawing; every other pack in "My shapes…", opened with the group of the pack open and in sight.
 */

/** What the press is called where it opens the Library. */
const IN_LIBRARY = 'Show in the Library'

/**
 * Whether the Library has a section for the pack in `folder` now: shapes of the pack are laid, the Library stands
 * (the left bar is there, the interface is shown and nothing is presented) and this browser groups shapes by pack.
 */
function libraryShows(folder: string): boolean {
  const { showUI, presenting } = useUI.getState()
  return laidPacks().some((pack) => pack.folder === folder) && !railAway() && showUI && !presenting && shapeGrouping() === 'pack'
}

/**
 * What a press that shows the pack is called. In "My shapes…" a pack with icons opens on its tiles; one that
 * brings shapes alone opens on a sentence that says where they are found, so its press promises no more than the pack.
 */
export function showPackSays(pack: Pack): string {
  if (libraryShows(pack.id)) return IN_LIBRARY
  return pack.icons.length > 0 ? 'Show in My shapes' : 'Show the pack'
}

/**
 * Shows the pack in `folder`, as the press said when it was drawn (`said`): in the Library where the press said
 * so and the Library still has the pack's section, else in "My shapes…". Nothing is kept in the browser.
 */
export function showPack(folder: string, said: string): void {
  if (said === IN_LIBRARY && libraryShows(folder)) openLibraryAt(folder)
  else openMyShapesAt(folder)
}
