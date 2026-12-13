import './layersHidden.css'
import { useId } from 'react'
import type { Layer } from '../../model/types'
import { bringLayerBack } from '../../remote/viewReach'
import { CUBE_CORNER } from '../../scene/stage/constants'
import { cubeShown } from '../../scene/stage/cubeShown'
import { nameOf } from '../../scene/stage/sheets/layerCut'
import { useUI } from '../../store/uiStore'
import { Button, Tooltip } from '../kit'
import { sideDoorShown, useSidePanelOpen } from '../sidePanel/away'
import { useLayersListed } from './stands'
import { bringBackSays, HEADING } from './words'

/**
 * Says on the stage which layers are hidden here, and brings each back by itself (docs/ARCHITECTURE.md §4.17).
 * A layer hidden here is hidden in this window alone, with nothing saved, and "Show everything" brings all of
 * them back at once: this list is the way to bring back one. It stands at the top right of the stage only
 * while a layer is hidden here (./stands.ts), and never takes the keyboard by itself: Tab reaches its rows.
 *
 * `hidden`: the two moments in which nothing over the stage is drawn, as for the bar "Show only": a diagram
 * being swapped for another, and files held over the page.
 */
export function LayersHiddenList({ hidden = false }: { hidden?: boolean }) {
  const layers = useLayersListed()
  if (layers.length === 0 || hidden) return null
  return <Listed layers={layers} />
}

/**
 * The list where it stands: in the corner of the stage itself, or, where something has that corner, under it
 * by the height that the view cube keeps: the cube in the 3D view, and in the flat view the button that shows
 * the side panel. The list gives way to both, never they to it.
 */
function Listed({ layers }: { layers: readonly Layer[] }) {
  const cube = useUI(cubeShown)
  const panelOpen = useSidePanelOpen()
  const door = useUI((s) => sideDoorShown(s, panelOpen))
  const heading = useId()

  return (
    <div className="layers-hidden" role="group" aria-labelledby={heading} data-testid="layers-hidden" style={cube || door ? { top: CUBE_CORNER.height } : undefined}>
      <span id={heading} className="layers-hidden__heading">
        {HEADING}
      </span>
      <ul className="layers-hidden__rows">
        {layers.map((layer) => {
          const name = nameOf(layer.name)
          const says = bringBackSays(name)
          return (
            <li key={layer.id}>
              <Tooltip content={says} side="left">
                <Button variant="ghost" size="sm" className="layers-hidden__row" aria-label={says} onClick={() => bringLayerBack(layer.id)}>
                  <span className="chrome-status__chip" style={{ background: layer.color }} aria-hidden="true" />
                  <span className="layers-hidden__name">{name}</span>
                </Button>
              </Tooltip>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
