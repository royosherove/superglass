import { ChevronDown, ChevronUp } from 'lucide-react'
import { useEffect } from 'react'
import type { NodeItem } from '../../model/types'
import { withZoneStrength, ZONE_STRENGTH_BOUNDS, ZONE_STRENGTHS_SET, zoneStrengths } from '../../model/zoneStrengths'
import { Button, Field, IconButton, Tooltip } from '../kit'
import { restyle } from '../shapeColours/write'
import { endGesture } from './edits'
import { FractionSlider } from './fields'
import { commonNumber } from './mixed'
import { REMOVE_ZONE_STRENGTHS, ZONE_STRENGTH_ROWS, ZONE_STRENGTHS_FOLD } from './zoneStrengthRowWords'
import { saysStrength } from './zoneStrengthsFold'
import type { ZoneStrengthsFold } from './zoneStrengthsFold'

type Row = (typeof ZONE_STRENGTHS_SET)[number]

/** What a row shows of one zone: the strength that the zone draws that part with, held to the bounds of the word; as without the word where the style holds what is no number. */
function shown(zone: NodeItem, { word, part }: Row): number {
  const drawn = zoneStrengths(zone.kind, zone.style)[part]
  if (!Number.isFinite(drawn)) return zoneStrengths(zone.kind, withZoneStrength(zone.style, word, undefined))[part]
  return Math.min(Math.max(drawn, ZONE_STRENGTH_BOUNDS.least), ZONE_STRENGTH_BOUNDS.most)
}

/** The small button at the end of the row "Opacity" that unfolds the three rows and folds them away. It names the rows only while they stand. */
export function ZoneStrengthsButton({ fold }: { fold: ZoneStrengthsFold }) {
  return (
    <IconButton
      id={fold.buttonId}
      size="sm"
      icon={fold.open ? <ChevronUp /> : <ChevronDown />}
      label={ZONE_STRENGTHS_FOLD}
      aria-expanded={fold.open}
      aria-controls={fold.open ? fold.rowsId : undefined}
      onClick={(e) => {
        fold.press()
        // A fold, not a menu: after a press of the pointer the keyboard goes back to the stage, as from the fold of the layers' footer; from the keyboard it stays, so Enter folds again and Tab goes on to the rows.
        if (e.detail > 0 && !e.currentTarget.matches(':focus-visible')) e.currentTarget.blur()
      }}
    />
  )
}

/**
 * THE THREE ROWS: Floor, how strong the floor of the zones is drawn, Frame, at which share of its strength
 * everything round them is drawn, and Title, at which share of its strength their title is drawn. Each slider
 * shows what the zones draw, "Mixed" where they differ, and lays the number that it says on every one of them
 * through the hand of the model: a whole drag is one step of Undo, and there is no step where no style changes. "Remove" stands under them while one of the zones says a word and
 * takes all three words off all of them in one step; pressed by a key, it hands the keyboard to the button of the
 * fold, since it goes with its press. It has a line of its own: the sliders keep their width.
 */
export function ZoneStrengthRows({ fold, zones }: { fold: ZoneStrengthsFold; zones: readonly NodeItem[] }) {
  const ids = zones.map((zone) => zone.id)
  // The rows can leave while their group stays (a zone is made another kind): a move that is cut short so still closes its undo step.
  useEffect(() => endGesture, [])
  return (
    <div id={fold.rowsId} className="insp-zone-strengths">
      {ZONE_STRENGTHS_SET.map((row) => (
        <Field key={row.word} label={ZONE_STRENGTH_ROWS[row.part].label}>
          <FractionSlider
            aria-label={ZONE_STRENGTH_ROWS[row.part].heard}
            value={commonNumber(zones, (zone) => shown(zone, row))}
            mixedAt={shown(zones[0], row)}
            onChange={(strength) => restyle(ids, (zone) => withZoneStrength(zone.style, row.word, strength))}
          />
        </Field>
      ))}
      {zones.some(saysStrength) && (
        <div className="insp-zone-strengths__remove">
          <Tooltip content={REMOVE_ZONE_STRENGTHS}>
            <Button
              size="sm"
              aria-label={REMOVE_ZONE_STRENGTHS}
              onClick={(e) => {
                if (e.detail === 0) document.getElementById(fold.buttonId)?.focus()
                restyle(ids, (zone) => ZONE_STRENGTHS_SET.reduce((style, { word }) => withZoneStrength(style, word, undefined), zone.style))
              }}
            >
              Remove
            </Button>
          </Tooltip>
        </div>
      )}
    </div>
  )
}
