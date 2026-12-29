import { useEffect } from 'react'
import { factoryGraph } from '../../factory'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { goOutside } from '../../ui/inside/goOutside'
import { registerInsideGraph } from '../../ui/inside/graphDoor'
import { registerGoOutside } from '../../ui/inside/outsideDoor'
import { closeRimMenu } from '../../ui/inside/rimMenu'
import { EndMarks } from './EndMarks'
import { RimArrows } from './RimArrows'
import { tellRim } from './rimBox'
import { framingIsAutomatic } from '../stage/Rig'
import { captureBegins, captureEnds, frameGrownRim, rimGained } from './rimCapture'
import { cancelRimDrag } from './rimDrag'
import { plateWidth } from './rimLayout'
import { measureWords } from './rimPaint'
import { drawnRim } from './rimSource'

/**
 * What the stage draws of the ways in and out of a diagram inside a shape: beside an end that says a shape
 * inside, its end mark; and, with a diagram inside open, the rim arrows of the shape the person came through.
 * None of it is a shape or a connector of the diagram, and none of it is drawn in a capture, an export or
 * while presenting: a picture of a diagram is the picture it was.
 */

/** Whether the stage draws this feature now: not in a capture, an export or while presenting. */
function isDrawn(): boolean {
  const ui = useUI.getState()
  return !ui.exporting && !ui.presenting
}

/**
 * Says to the fit what is drawn of the rim, for the document and the interface as they are this moment. The
 * stores call their listeners before `set` returns, so the fit that lands a diagram (it is asked for right
 * after the document changed) already frames the rim of that diagram.
 */
function tell(): void {
  const { doc } = useDoc.getState()
  const ui = useUI.getState()
  const drawn = isDrawn()
  const arrows = drawn ? drawnRim(doc, ui.appMode === 'factory', ui.activeLayerId) : []
  // What a capture hides for a while is no arrow lost and none gained: only what is drawn is compared.
  const gained = drawn && rimGained(doc.openDiagramId ?? null, arrows)
  tellRim(arrows.length > 0 ? doc : null, arrows, (words) => plateWidth(measureWords(words)), isDrawn)
  // One more arrow at the rim of the diagram that stands open (its first shape was put down): framed again, with it,
  // where the camera still stands as the automatic framing left it.
  if (gained) frameGrownRim(framingIsAutomatic)
}

export function InsideLayer() {
  const drawn = useUI((s) => !s.exporting && !s.presenting)
  // The lists name the shape the app chooses from the graph the runtime holds, and their row "Go to …" leaves
  // by the going: the stage hands both in.
  useEffect(() => {
    registerInsideGraph(factoryGraph)
    registerGoOutside(goOutside)
    tell()
    const offDoc = useDoc.subscribe(tell)
    const offUI = useUI.subscribe((state, before) => {
      // A capture shows the stage as the camera stands, and so does presenting: for as long as either lasts
      // the drawing is framed without its rim.
      if (state.exporting && !before.exporting) captureBegins()
      if (state.presenting && !before.presenting) captureBegins()
      if (state.exporting !== before.exporting || state.presenting !== before.presenting || state.appMode !== before.appMode || state.activeLayerId !== before.activeLayerId || state.phaseHolds?.phase !== before.phaseHolds?.phase) tell()
      if (!state.exporting && before.exporting) captureEnds()
      if (!state.presenting && before.presenting) captureEnds()
    })
    return () => {
      offDoc()
      offUI()
      tellRim(null)
      registerInsideGraph(null)
      registerGoOutside(null)
      cancelRimDrag()
      closeRimMenu()
    }
  }, [])
  // A capture that begins takes the plate out of the hand and the list off the page.
  useEffect(() => {
    if (drawn) return
    cancelRimDrag()
    closeRimMenu()
  }, [drawn])
  if (!drawn) return null
  return (
    <>
      <EndMarks />
      <RimArrows />
    </>
  )
}
