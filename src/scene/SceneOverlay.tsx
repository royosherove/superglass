import './overlay/overlay.css'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { backgroundOf } from '../model/backgroundOf'
import { selectionColor } from '../model/colors'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { CanvasColourLayer } from '../ui/canvas/mount'
import { usePlaceLineStands } from '../ui/chrome/leanStands'
import { LayersHiddenList } from '../ui/layersHidden/LayersHiddenList'
import { PhaseBar } from '../ui/phases/PhaseBar'
import { FileDrop } from './overlay/FileDrop'
import { FirstRunHints } from './overlay/FirstRunHints'
import { LabelEditor } from './overlay/LabelEditor'
import { ShowOnlyBar } from './overlay/ShowOnlyBar'
import { StageContextMenu } from './overlay/StageContextMenu'
import { trackPresses } from './overlay/stageDom'

/**
 * HTML drawn over the canvas by the overlay module: the inline label editor, the context menu, the panel for
 * the canvas's colour that the menu leads to, the hint shown while files are dragged over the stage, the hints
 * on an empty diagram (Basic's: in AI factory the open view's card is the invitation), the bar that says a
 * person's "show only" is on, and the list of the layers that are hidden here, each with its way back.
 *
 * Lives inside `.app__overlay`. Its root covers the stage but takes no pointer events, so the stage keeps
 * receiving them; the pieces inside listen on the stage themselves. Nothing here is drawn during a capture,
 * nor while one diagram is being swapped for another (a shape exploding into its diagram, or collapsing back):
 * all of it is about the diagram on the stage, and for that moment there is not one to be about.
 */
export function SceneOverlay() {
  const root = useRef<HTMLDivElement>(null)
  const background = useDoc((s) => backgroundOf(s.doc))
  const exporting = useUI((s) => s.exporting)
  const swapping = useUI((s) => s.diagramTransition !== null)
  const [filesHeld, setFilesHeld] = useState(false)
  // Where the place line of the simple UI stands, a chip of that line says that shapes are not shown: the bar on the drawing is not drawn.
  const saidByLine = usePlaceLineStands()

  useEffect(() => trackPresses(), [])

  // The diagram's colours, for the pieces that must read against the page rather than against the interface.
  const colours: CSSProperties & Record<'--so-page' | '--so-select', string> = {
    '--so-page': background,
    '--so-select': selectionColor(background),
  }

  // Everything stays mounted through a capture or a swap: the editor has to commit what was typed on its way
  // out, and the menu and the drop target keep their listeners. Each piece hides itself for as long as it lasts.
  return (
    <div ref={root} className="scene-overlay" style={colours}>
      <FirstRunHints hidden={exporting || swapping || filesHeld} />
      {/* The note about files being held takes the same place at the top of the stage for as long as they are. */}
      <PhaseBar hidden={exporting || swapping || filesHeld} />
      <ShowOnlyBar hidden={exporting || swapping || filesHeld || saidByLine} />
      <LayersHiddenList hidden={swapping || filesHeld} />
      <FileDrop host={root} onHeldChange={setFilesHeld} />
      <LabelEditor />
      <StageContextMenu host={root} />
      <CanvasColourLayer />
    </div>
  )
}
