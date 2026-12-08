import { aboutHearing } from '../server'
import { allowedBefore, whisperHere } from '../voice'
import { createTrial } from './trial'

/** "Try it" in this page: Whisper through the app's own server, on a microphone of the trial's own. */
export const trial = createTrial({
  recogniser: whisperHere('trial'),
  about: aboutHearing,
  allowedBefore,
  now: () => performance.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
})
