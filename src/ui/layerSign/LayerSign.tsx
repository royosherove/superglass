import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { plateAndInk } from '../../scene/stage/sheets/palette'
import { onLayerInHand } from '../../scene/stage/sheets/pulse'
import { getDoc, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { useLandingLayer } from '../layers/landingLayer'
import { flatStageSpeaks, flatStageSpeaksNow, signIsOfThePage } from './speaks'
import { useSignPlace } from './usePlace'
import { layerSignStays, layerSignWords } from './words'
import './layerSign.css'

/**
 * True from the moment a layer becomes the one in hand where the flat stage speaks (`flatStageSpeaksNow`) for
 * as long as its words stay (`layerSignStays`); a new moment while it is true starts the stay again. In 3D the
 * layer's sheet speaks, and nothing is said here.
 */
function useLayerWasSaid(): boolean {
  const [said, setSaid] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = onLayerInHand(({ layerId }) => {
      const layer = getDoc().layers.find((one) => one.id === layerId)
      if (!layer || !flatStageSpeaksNow()) return
      setSaid(true)
      clearTimeout(timer)
      timer = setTimeout(() => setSaid(false), layerSignStays(layer))
    })
    return () => {
      stop()
      clearTimeout(timer)
    }
  }, [])
  return said
}

/**
 * The layer in hand, said on the flat stage (a whole factory is built from the keyboard, across its layers,
 * and before an audience). In the flat view the layers lie on one another
 * and no sheet lights up, so nothing on the stage said where the next shape would go. Now the layer's name
 * stands at the top middle of the free part of the stage, on a plate of the layer's colour, with what will
 * happen there: for a moment each time another layer becomes the one in hand (told once, by
 * scene/stage/sheets/pulse.ts), and for as long as a shape is armed in a drawing of more than one layer, then of
 * the layer that the shape would land on (../layers/landingLayer.ts). Where a message of the app, a bar of the
 * stage or the selection stands on that place it stands under them (./place.ts).
 *
 * AI factory's and the flat view's alone. It is part of the page, so it is fixed in pixels, grows with the
 * interface and is in no picture and no clip; it is never there while presenting. It takes no keyboard and no
 * pointer and is hidden from a screen reader: the layers' own announcement speaks already. It carries no
 * toolbar role and no `data-stage-bar`: it is no bar of the stage, so the free part of the stage and the camera
 * are the same with it and without it.
 */
function Sign() {
  const ofThePage = useUI(signIsOfThePage)
  const speaks = useUI(flatStageSpeaks)
  const armed = useUI((s) => s.placing !== null)
  const layer = useLandingLayer()
  const severalLayers = useDoc((s) => s.doc.layers.length > 1)
  const said = useLayerWasSaid()

  const up = speaks && layer !== undefined && (said || (armed && severalLayers))
  const sign = useSignPlace(up)
  if (!ofThePage || !layer) return null

  const words = layerSignWords(layer)
  const { plate, ink } = plateAndInk(layer.color)
  const style = { '--layer-sign-plate': plate, '--layer-sign-ink': ink } as CSSProperties
  return (
    <div ref={sign} className="layer-sign" data-shown={up ? '' : undefined} aria-hidden="true" style={style}>
      <span className="layer-sign__name">{words.name}</span>
      <span>{words.after}</span>
    </div>
  )
}

export function LayerSign() {
  return (
    <Boundary name="Layer in hand">
      <Sign />
    </Boundary>
  )
}
