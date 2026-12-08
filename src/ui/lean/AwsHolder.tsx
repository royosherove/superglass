import { useEffect } from 'react'
import type { RefObject } from 'react'
import { useUI } from '../../store/uiStore'
import { useRailAway } from '../chrome/leanStands'
import { useCommand } from '../chrome/useCommand'
import { Flyout } from '../kit'
import { armedConcept } from '../rail/arm'
import { AWS_SECTION } from '../rail/aws'
import { AwsPanel } from '../rail/AwsDoor'
import { setAwsDoorOpen, useAwsDoorOpen } from '../rail/awsDoorOpen'
import { useLastUsed } from '../rail/lastUsed'
import { RailFrame } from '../rail/railFrame'

/*
 * AWS'S DOOR WHERE THE SIMPLE UI (UI-v2) HAS NO RAIL. The door is the rail's (../rail/AwsDoor.tsx): a flag says
 * that it stands open, the registry's command raises the flag, and the rail's own button holds the panel. With
 * the rail away (../chrome/leanStands.ts) the same panel hangs on “Shape…”, the tool line's first button, whose
 * list ends in the door's name. The kit's flyout carries it, at the button's right, inside the rail's frame,
 * which is handed the stage's cell here: the panel begins where the stage begins and ends above the tool line,
 * as it does beside the rail. It wears the door's classes; its frame, its foot and its width are rules of the
 * rail's sheet, which is in the first download with the rail's file (src/App.tsx).
 *
 * ONE PANEL ON “Shape…”. The kit does not count a press on a flyout's anchor as outside, and here that press
 * opens the list of shapes: whichever of the two opens puts the other away.
 *
 * NO DOOR WHERE NONE CAN STAND: that is the watch's to see to (./awsDoorWatch.ts), which is no part and lives
 * while the interface is hidden.
 */

/** The registry's command of the door: the panel stands under its title. */
const AWS_DOOR = 'insert.aws'
/** The door's classes in the rail's sheet (../rail/rail.css), as the rail's own door wears them. */
const DOOR_CLASSES = 'rail-flyout rail-flyout--library'

/** The stage's cell (src/App.tsx), which the door's frame asks where the stage begins, as it asks the rail beside the rail: read from the page at the instant it is asked. */
const STAGE_CELL: RefObject<HTMLElement | null> = {
  get current() {
    return document.querySelector<HTMLElement>('.app__stage')
  },
}

const lower = (): void => setAwsDoorOpen(false)

export interface AwsHolderProps {
  /** “Shape…”, the button the door hangs on. */
  shape: RefObject<Element | null>
  /** Whether the list of shapes that “Shape…” opens stands open. */
  listOpen: boolean
  /** Opens or closes that list: the same function at every drawing. */
  setListOpen: (open: boolean) => void
}

/** The door's panel on “Shape…”, open by the door's flag. It draws nothing while the rail stands: there the rail's own door reads the flag. */
export function AwsHolder({ shape, listOpen, setListOpen }: AwsHolderProps) {
  const railAway = useRailAway()
  const flagUp = useAwsDoorOpen()
  const { title } = useCommand(AWS_DOOR)

  useEffect(() => {
    if (listOpen) lower()
  }, [listOpen])
  useEffect(() => {
    if (flagUp) setListOpen(false)
  }, [flagUp, setListOpen])
  // A holder that leaves the page with its door open (the interface is hidden, the tool line failed) leaves no flag up: the door does not open by itself when the holder is back.
  useEffect(() => lower, [])

  return (
    <RailFrame value={STAGE_CELL}>
      <Flyout open={railAway && flagUp} onClose={lower} anchor={shape} label={title} className={DOOR_CLASSES}>
        {({ close }) => <HeldPanel close={close} />}
      </Flyout>
    </RailFrame>
  )
}

/** The door's panel of today, handed what the rail hands it: the kind in the hand, and the service of AWS that was used last. */
function HeldPanel({ close }: { close: () => void }) {
  const armed = useUI((state) => armedConcept(state.tool, state.placing))
  const used = useLastUsed()
  return <AwsPanel armed={armed} lastUsedId={used[AWS_SECTION] ?? null} close={close} />
}
