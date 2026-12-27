import { APPEARS, areDefaults, PULSES, SHAPES, SIZES } from '../../hereMarker/choice'
import { colourOn, READY_COLOURS } from '../../hereMarker/colours'
import { AFTER_GOING, APPEARS_NAMES, APPEARS_ROW, COLOUR_ROW, COLOUR_SAYS, MARKER_TITLE, MARKER_WHOSE, PULSES_NAMES, PULSES_ROW, RESET_MARKER, SHAPE_NAMES, SHAPE_ROW, SIZE_NAMES, SIZE_ROW, STANDS_STILL } from '../../hereMarker/words'
import { backgroundOf } from '../../model/backgroundOf'
import { useDoc } from '../../store/docStore'
import { Button, ColorField, Field, Select } from '../kit'
import { useLessMotionAsked } from './lessMotion'
import { chooseMarker, markerInUse, onMarkerChange, resetMarker, useMarker } from './markerChoices'
import { MarkerPicture } from './MarkerPicture'
import { MarkerPlayPicture } from './MarkerPlayPicture'
import type { SettingsPart } from './part'
import { useRowInHand } from './picturePlay'
import { ShownSwitch } from './ShownSwitch'

/** How high the picture of a form is drawn in the list of "Shape". */
const IN_A_LIST = 28

/** The row of the part that something on the page lies in, if it lies in one. */
const rowOf = (on: EventTarget | null): Element | undefined => (on instanceof Element ? on.closest('.settings__flag-row') : null) ?? undefined

/** What stands beside the part's heading: the switch that shows or hides the marker, turned without opening the part's rows. */
function MarkerShown() {
  const { shown } = useMarker()
  return <ShownSwitch of={MARKER_TITLE} shown={shown} onChange={(now) => chooseMarker('shown', now)} />
}

/**
 * The rows of the part "Marker on what is selected" of Settings, behind its heading (how the marker looks is a
 * person's own to choose): its form, its colour, when it pulses, how large it is and when it appears. A choice
 * holds at once. Under the rows a small picture shows the marker as it is set and plays, for the row in hand,
 * when it appears and how it pulses (./MarkerPlayPicture.tsx).
 * While the marker is not shown the rows are greyed and keep their values. The last line says where the marker
 * never shows, and ends in the part's own reset, greyed while every choice is its default.
 */
export function MarkerPart() {
  const marker = useMarker()
  const canvas = useDoc((s) => backgroundOf(s.doc))
  const lessMotion = useLessMotionAsked()
  const { inHand, hears } = useRowInHand<Element | null>(null, rowOf)
  const atDefaults = areDefaults(marker)
  const off = marker.shown === 'never'
  return (
    <>
      <div className="settings__flag-rows settings__marker-rows" {...hears}>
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
        <Field label={APPEARS_ROW} hint={marker.appears === 'going' ? AFTER_GOING : undefined} className="settings__flag-row">
          <Select value={marker.appears} disabled={off} options={APPEARS.map((appears) => ({ value: appears, label: APPEARS_NAMES[appears] }))} onChange={(appears) => chooseMarker('appears', appears)} />
        </Field>
      </div>
      <MarkerPlayPicture marker={marker} canvas={canvas} pointed={inHand.pointed} comings={inHand.comings} />
      <div className="settings__part-end">
        <p className="settings__flag-whose">{MARKER_WHOSE}</p>
        {/* Greyed and not switched off, as the dialog's own reset: a button switched off under the hand drops the keyboard to the page. */}
        <Button size="sm" aria-disabled={atDefaults || undefined} onClick={() => !atDefaults && resetMarker()}>
          {RESET_MARKER}
        </Button>
      </div>
    </>
  )
}

/** The part's row of the list of Settings' parts (./parts.ts): one line as Settings opens, the switch beside its heading and its rows behind it. */
export const MARKER_PART: SettingsPart = {
  id: 'marker',
  title: MARKER_TITLE,
  Beside: MarkerShown,
  folds: true,
  Body: MarkerPart,
  preview: 'picture',
  atDefaults: () => areDefaults(markerInUse()),
  reset: resetMarker,
  onChange: onMarkerChange,
}
