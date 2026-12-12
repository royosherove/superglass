import type { Pack } from '../../extend/packs/client'
import { openMyShapesAt } from '../myShapes/shownPack'

/**
 * Shows a pack of the workspace to a person who asked to see it: the one place that says where. Today that is
 * "My shapes…", opened with the group of the pack open and in sight.
 */
export const showPack = (folder: string): void => openMyShapesAt(folder)

/**
 * What a press that shows the pack is called. A pack with icons opens on its tiles; one that brings shapes
 * alone opens on a sentence that says where they are found, so its press promises no more than the pack.
 */
export const showPackSays = (pack: Pack): string => (pack.icons.length > 0 ? 'Show in My shapes' : 'Show the pack')
