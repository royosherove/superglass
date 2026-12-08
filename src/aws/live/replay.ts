import { receiveFeedMessage } from '../../sim/liveFeed'
import { useDoc } from '../../store/docStore'
import type { Seen } from '../seen'
import { recordedEvents, recordedSeen } from './asEvents'
import { anyOnDrawing } from './play'
import { beginPlay } from './store'
import { RECORDED_FROM } from './words'

/**
 * "Play the recorded request": the recorded events come in by the one door of live events, as if a connection had
 * posted them. So they are counted as every message is, and a person who stopped live events stops these too.
 * What the bar says of it is of this play alone.
 */
export function playRecorded(): void {
  beginPlay()
  receiveFeedMessage(recordedEvents(), RECORDED_FROM)
}

/** What the recording calls, read once. */
let called: readonly Seen[] | null = null

/** Whether a play would show anything on the drawing this tab has: a shape of it stands for something the recording calls. */
export function recordedIsOnDrawing(): boolean {
  called ??= recordedSeen()
  return anyOnDrawing(useDoc.getState().doc, called)
}
