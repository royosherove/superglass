import { connectorLook, pictureRevision } from '../../factory/stage'
import { hoverNow } from '../../hoverFlow/clock'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { onStageOf } from '../../ui/neighbours/ways'
import { drawnRoutes } from '../handles/carried'
import type { FlowReads } from './dotMesh'

/** What the mesh of the dots reads of the page (./HoverFlow.tsx). Drawn in both interfaces, and in a saved picture only where the film of a recording shows what the pointer did. */
export const PAGE_READS: FlowReads = {
  clock: hoverNow,
  drawn: () => {
    const { exporting, filmShowsHover } = useUI.getState()
    return !exporting || filmShowsHover
  },
  doc: () => useDoc.getState().doc,
  routes: drawnRoutes,
  onStage: onStageOf,
  wearsWait: (connector) => connectorLook(connector).tie !== undefined,
  picture: pictureRevision,
}
