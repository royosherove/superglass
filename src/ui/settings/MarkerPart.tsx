import { areDefaults, PULSES, SHAPES, SHOWN, SIZES } from '../../hereMarker/choice'
import { colourOn, READY_COLOURS } from '../../hereMarker/colours'
import { COLOUR_ROW, COLOUR_SAYS, MARKER_TITLE, MARKER_WHOSE, PULSES_NAMES, PULSES_ROW, RESET_MARKER, SHAPE_NAMES, SHAPE_ROW, SHOWN_NAMES, SHOWN_ROW, SIZE_NAMES, SIZE_ROW, STANDS_STILL } from '../../hereMarker/words'
import { useDoc } from '../../store/docStore'
import { Button, ColorField, Field, Select } from '../kit'
import { useLessMotionAsked } from './lessMotion'
import { chooseMarker, markerInUse, onMarkerChange, resetMarker, useMarker } from './markerChoices'
import { MarkerPicture } from './MarkerPicture'
import type { SettingsPart } from './part'

/** How high the picture of a form is drawn in the list of "Shape". */
const IN_A_LIST = 28

/**
 * The part "Marker on what is selected" of Settings (how the marker looks is a person's own to choose):
 * whether the marker shows, its form, its colour, when it pulses and how large it is. A choice holds at once.
 * "Shown" stands first and is the one way to turn the marker off: with "Never" the rows under it are greyed and
 * keep their values. Under the rows the part's own reset, greyed while every choice is its default.
 */
export function MarkerPart() {
  const marker = useMarker()
  const canvas = useDoc((s) => s.doc.settings.background)
  const lessMotion = useLessMotionAsked()
  const atDefaults = areDefaults(marker)
  const off = marker.shown === 'never'
  return (
    <>
      <p className="settings__flag-whose">{MARKER_WHOSE}</p>
      <div className="settings__flag-rows">
        <Field label={SHOWN_ROW} className="settings__flag-row">
          <Select value={marker.shown} options={SHOWN.map((shown) => ({ value: shown, label: SHOWN_NAMES[shown] }))} onChange={(shown) => chooseMarker('shown', shown)} />
        </Field>
        <Field label={SHAPE_ROW} className="settings__flag-row">
          <Select
            value={marker.shape}
            disabled={off}
            options={SHAPES.map((shape) => ({ value: shape, label: SHAPE_NAMES[shape], icon: <MarkerPicture look={{ ...marker, shape }} canvas={canvas} high={IN_A_LIST} /> }))}
            onChange={(shape) => chooseMarker('shape', shape)}
          />
        </Field>
        <Field label={COLOUR_ROW} hint={COLOUR_SAYS} className="settings__flag-row">
          <ColorField
            value={marker.colour}
            label={COLOUR_ROW}
            swatches={[...READY_COLOURS]}
            allowAuto
            autoPreview={colourOn('auto', canvas)}
            showValue
            disabled={off}
            onChange={(colour) => chooseMarker('colour', colour)}
          />
        </Field>
        <Field label={PULSES_ROW} hint={lessMotion ? STANDS_STILL : undefined} className="settings__flag-row">
          <Select value={marker.pulses} disabled={off} options={PULSES.map((pulses) => ({ value: pulses, label: PULSES_NAMES[pulses] }))} onChange={(pulses) => chooseMarker('pulses', pulses)} />
        </Field>
        <Field label={SIZE_ROW} className="settings__flag-row">
          <Select value={marker.size} disabled={off} options={SIZES.map((size) => ({ value: size, label: SIZE_NAMES[size] }))} onChange={(size) => chooseMarker('size', size)} />
        </Field>
      </div>
      {/* Greyed and not switched off, as the dialog's own reset: a button switched off under the hand drops the keyboard to the page. */}
      <Button size="sm" className="settings__flag-reset" aria-disabled={atDefaults || undefined} onClick={() => !atDefaults && resetMarker()}>
        {RESET_MARKER}
      </Button>
    </>
  )
}

/** The part's row of the list of Settings' parts (./parts.ts). */
export const MARKER_PART: SettingsPart = {
  id: 'marker',
  title: MARKER_TITLE,
  Body: MarkerPart,
  atDefaults: () => areDefaults(markerInUse()),
  reset: resetMarker,
  onChange: onMarkerChange,
}
