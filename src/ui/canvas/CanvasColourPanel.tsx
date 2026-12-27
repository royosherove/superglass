import { useMemo, useState } from 'react'
import { backgroundOf } from '../../model/backgroundOf'
import { BACKGROUNDS } from '../../model/defaults'
import { CANVAS_COLOUR } from '../../scene/overlay/showProperties'
import { useDoc } from '../../store/docStore'
import { oneUndoStep } from '../inspector/bind'
import { patchSettings } from '../inspector/edits'
import { ColorPanel, PopoverAt, sameColor } from '../kit'
import type { ColorSwatch } from '../kit'
import { closeCanvasColour, useCanvasColour } from './colourPanel'

/**
 * "Choose a canvas colour…": the kit's colour palette in the kit's popover, where the canvas was right-clicked
 * (asked for from the list of commands or the View menu: at the middle of the stage). The ready-made colours, a
 * field for a colour's code and the system's picker, with the keyboard in it. It writes the document's one canvas
 * colour as the Design tab's field "Canvas colour" does: a change is one undo step, and so is a whole drag
 * in the system's picker. It needs no side panel, so it works with a shape selected and with the interface hidden.
 */

/** Whether a colour is one of the ready-made ones, by the rule the kit's palette ticks a colour with. */
function isReadyMade(colour: string): boolean {
  return BACKGROUNDS.some((preset) => sameColor(preset.color, colour))
}

/**
 * The colours on offer: the ready-made ones, and with them the colour of the person's own that the canvas had
 * last, where it had one. The kit's palette puts the keyboard on the colour in force when that is on offer and
 * on the first colour when it is not, where Enter would put the first colour in the place of the person's own;
 * and a ready-made colour that is tried can be left again for the person's own.
 */
function coloursOnOffer(own: string | null): ColorSwatch[] {
  return own === null ? BACKGROUNDS : [...BACKGROUNDS, { id: 'own', name: 'Your colour', color: own }]
}

export default function CanvasColourPanel() {
  const at = useCanvasColour((s) => s.at)
  const background = useDoc((s) => backgroundOf(s.doc))
  // The colour of the person's own that the canvas had last, also one made in this panel: it is the colour in
  // force until a ready-made one is tried, and stays on offer then.
  const [own, setOwn] = useState<string | null>(null)
  if (!isReadyMade(background) && background !== own) setOwn(background)
  const swatches = useMemo(() => coloursOnOffer(own), [own])
  return (
    <PopoverAt position={at} onClose={closeCanvasColour} label={CANVAS_COLOUR} className="k-colorpop">
      {({ close }) => (
        <ColorPanel
          value={background}
          onChange={(color) => patchSettings({ background: color })}
          {...oneUndoStep}
          label={CANVAS_COLOUR}
          swatches={swatches}
          allowAuto={false}
          close={close}
        />
      )}
    </PopoverAt>
  )
}
