import { Button, Field, Slider } from '../kit'
import { ShownSwitch } from './ShownSwitch'
import { DEFAULT_WALLS, isDefaultWalls, WALL_SIZES, wallsOf } from './zoneWallChoice'
import { chooseZoneWalls, resetZoneWalls, useZoneWalls } from './zoneWallChoices'
import { ZoneWallPicture } from './ZoneWallPicture'

/** The part's heading in Settings (its row is in ./parts.ts). */
export const ZONE_WALLS_TITLE = 'Zone walls'

/** The part's id in ./parts.ts: what opens Settings at this part names it by this. */
export const ZONE_WALLS_PART = 'zoneWalls'

/** What follows the part's choices, and what never does: the line that ends the part's rows. */
export const ZONE_WALLS_WHOSE = 'Only a picture or a film of the stage shows the walls as you see them; other exports have the usual walls.'

/** Said under "Size" while the walls are not shown: the slider is greyed. */
export const WALLS_NOT_SHOWN = 'The walls are not shown, so a zone is a flat frame.'

/** The part's own reset: the walls' defaults come back, and every other part of Settings stays as it is. */
export const RESET_WALLS = 'Reset the walls'

/** What the slider says beside its track: the size's name, and which one is the usual. */
function sizeSaid(stop: number): string {
  const { value, label } = WALL_SIZES[stop]
  return value === DEFAULT_WALLS.size ? `${label} (usual)` : label
}

/** What stands beside the part's heading: the switch that shows or hides a zone's walls, turned without opening the part's rows. */
export function ZoneWallsShown() {
  const { shown } = useZoneWalls()
  return <ShownSwitch of={ZONE_WALLS_TITLE} shown={shown} onChange={(now) => chooseZoneWalls('shown', now)} />
}

/**
 * The rows of the part "Zone walls" of Settings, behind its heading (the walls' size is a person's to choose,
 * with a preview of the choice): how large a zone's walls are, and beside the slider a walled zone with two
 * shapes as the choice draws it. A choice holds at once and the stage follows as the slider moves. While the
 * walls are not shown the slider is greyed and keeps its size. The last line says what follows the choices, and
 * ends in the part's own reset, greyed while both choices are their defaults.
 */
export function ZoneWallPart() {
  const chosen = useZoneWalls()
  const atDefaults = isDefaultWalls(chosen)
  const hidden = chosen.shown === 'never'
  return (
    <>
      {/* A row that takes the keyboard brings the whole part into view: the picture beside it shows what the keys do. */}
      <div className="settings__flag-rows" onFocus={(event) => event.currentTarget.scrollIntoView({ block: 'nearest' })}>
        <Field label="Size" hint={hidden ? WALLS_NOT_SHOWN : undefined} className="settings__flag-row settings__walls-size">
          <Slider
            value={WALL_SIZES.findIndex((size) => size.value === chosen.size)}
            max={WALL_SIZES.length - 1}
            format={sizeSaid}
            disabled={hidden}
            onChange={(stop) => chooseZoneWalls('size', WALL_SIZES[stop].value)}
          />
        </Field>
        <ZoneWallPicture walls={wallsOf(chosen)} />
      </div>
      <div className="settings__part-end">
        <p className="settings__flag-whose">{ZONE_WALLS_WHOSE}</p>
        {/* Greyed and not switched off, as the dialog's own reset: a button switched off under the hand drops the keyboard to the page. */}
        <Button size="sm" aria-disabled={atDefaults || undefined} onClick={() => !atDefaults && resetZoneWalls()}>
          {RESET_WALLS}
        </Button>
      </div>
    </>
  )
}
