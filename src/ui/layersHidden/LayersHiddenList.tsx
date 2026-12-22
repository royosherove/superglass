import './layersHidden.css'
import { useId, useRef } from 'react'
import type { CSSProperties, RefObject } from 'react'
import { PUT_ALL_LAYERS_BACK, PUT_ALL_LAYERS_BACK_HINT, PUT_ALL_LAYERS_BACK_TITLE } from '../../commands/defs/layerRaise'
import { runCommand } from '../../commands/registry'
import type { Layer } from '../../model/types'
import { bringLayerBack } from '../../remote/viewReach'
import { nameOf } from '../../scene/stage/sheets/layerCut'
import { raisedLabel } from '../chrome/statusText'
import type { Raised } from '../chrome/statusText'
import { Button, Tooltip } from '../kit'
import { useColumnTop } from '../stageRoom/topRightColumn'
import { useLayersListed, useListEndsWithPutBack, useRaisedToPutBack } from './stands'
import { bringBackSays, HEADING, putBackSays } from './words'

/**
 * Says on the stage which layers are hidden here, and brings each back by itself (docs/ARCHITECTURE.md §4.17).
 * A layer hidden here is hidden in this window alone, with nothing saved, and "Show everything" brings all of
 * them back at once: this list is the way to bring back one. It stands at the top right of the stage only
 * while a layer is hidden here (./stands.ts), and never takes the keyboard by itself: Tab reaches its rows.
 *
 * While no layer is hidden here and a layer is raised in the 3D view, a block stands in the same place: it
 * says what is raised, and its button puts every layer back at a press. While a layer is hidden here and a
 * layer is raised, the list ends with that button, which then brings the hidden layers back too.
 *
 * `hidden`: the two moments in which nothing over the stage is drawn, as for the bar "Show only": a diagram
 * being swapped for another, and files held over the page.
 */
export function LayersHiddenList({ hidden = false }: { hidden?: boolean }) {
  const layers = useLayersListed()
  const raised = useRaisedToPutBack()
  if (hidden) return null
  if (layers.length > 0) return <Listed layers={layers} />
  return raised.length > 0 ? <RaisedBlock raised={raised} /> : null
}

/**
 * Where the block stands: in the corner of the stage itself, or, where something has that corner, under it
 * by the height that the view cube keeps: the cube in the 3D view, and in the flat view the button that shows
 * the side panel; and under the corner of Record while that stands. The block gives way to all three, never
 * they to it: the one place of the stage's top right says how far down (../stageRoom/topRightColumn.ts).
 */
function usePlace(): { ref: RefObject<HTMLDivElement | null>; style: CSSProperties | undefined } {
  const block = useRef<HTMLDivElement>(null)
  const top = useColumnTop('layers', block)
  return { ref: block, style: top === undefined ? undefined : { top } }
}

/**
 * The button that puts every layer back: the outlined one of the kit, so that it is seen as a button before a
 * pointer or the keyboard is near. It runs the command through the registry, so there is one way to put every
 * layer back. `tip`: what more a press does than the words say.
 */
function PutBackButton({ says, tip }: { says: string; tip?: string }) {
  return (
    <Tooltip content={tip} side="left">
      <Button size="sm" className="layers-hidden__act" data-command={PUT_ALL_LAYERS_BACK} onClick={() => runCommand(PUT_ALL_LAYERS_BACK)}>
        {says}
      </Button>
    </Tooltip>
  )
}

/**
 * The block for the raised layers: what is raised, in the words of the status bar, then the button that puts
 * them back. A screen reader hears the block as a group named by those words.
 */
function RaisedBlock({ raised }: { raised: readonly Raised[] }) {
  const state = useId()
  return (
    <div className="layers-hidden layers-hidden--raised" role="group" aria-labelledby={state} data-testid="layers-hidden" {...usePlace()}>
      <span id={state} className="layers-hidden__state">
        {raisedLabel(raised)}
      </span>
      <PutBackButton says={putBackSays(raised.length)} />
    </div>
  )
}

function Listed({ layers }: { layers: readonly Layer[] }) {
  const place = usePlace()
  const heading = useId()
  const endsWithPutBack = useListEndsWithPutBack()

  return (
    <div className="layers-hidden" role="group" aria-labelledby={heading} data-testid="layers-hidden" {...place}>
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
      {endsWithPutBack && <PutBackButton says={PUT_ALL_LAYERS_BACK_TITLE} tip={PUT_ALL_LAYERS_BACK_HINT} />}
    </div>
  )
}
