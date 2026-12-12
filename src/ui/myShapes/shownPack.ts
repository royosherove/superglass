import { useUI } from '../../store/uiStore'

/** The folder of the pack whose group the next opening of "My shapes…" shows open; null for an opening as usual. */
let folder: string | null = null

/** Opens "My shapes…" with the group of the pack in `pack` open and in sight. */
export function openMyShapesAt(pack: string): void {
  folder = pack
  useUI.getState().openDialog('myShapes')
}

/** The pack that the opening that is under way shows open; null where it was opened by its menu row or its command. */
export const packToShow = (): string | null => folder

/** Said once the dialog stands: the next opening shows every group closed again. */
export function packWasShown(): void {
  folder = null
}
