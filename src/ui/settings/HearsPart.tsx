import { useRef } from 'react'
import { HearingRows } from '../voice/hearing/HearingRows'
import { HEARS_PART_ID, HEARS_TITLE } from './hearsWords'
import { useInSight } from './inSight'
import type { SettingsPart } from './part'

/**
 * The rows of the part "How the app hears" of Settings, behind its heading: what hears and whether it answers, the
 * steps that start Whisper on a person's own computer, "Try it" and when a spoken message is sent. They are the
 * rows of ../voice/hearing/HearingRows.tsx and are written nowhere a second time. They stay in the page while the
 * heading's line is closed and while another tab shows: the server is asked what can hear only while they are in
 * sight, and "Try it" holds no microphone behind a closed line.
 */
function HearsPart() {
  const part = useRef<HTMLDivElement>(null)
  return (
    <div ref={part}>
      <HearingRows shown={useInSight(part)} />
    </div>
  )
}

/**
 * The part's row of the list of Settings' parts (./parts.ts). To the dialog's foot it is always at its defaults:
 * the tab has no reset, and the one thing that the part sets, when a spoken message is sent, is one press to put
 * back. It changes nothing to see or hear in Settings, and its closed line says nothing of that choice.
 */
export const HEARS_PART: SettingsPart = {
  id: HEARS_PART_ID,
  title: HEARS_TITLE,
  folds: true,
  Body: HearsPart,
  atDefaults: () => true,
  reset: () => undefined,
  onChange: () => () => undefined,
}
