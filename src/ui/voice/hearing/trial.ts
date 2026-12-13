import { createStore } from 'zustand/vanilla'
import type { StoreApi } from 'zustand/vanilla'
import type { HearingAbout } from '../../../voice/about'
import { TRIAL_AT_MOST_MS } from '../../../voice/pause'
import type { HearingFault, Recogniser } from '../../../voice/recogniser'
import type { TrialMiss } from './words'

/**
 * "Try it": ONE sentence heard and shown with how long it took, on a recogniser of its own. It lays nothing
 * in the message box, sends nothing to the agent, and closes its track when the sentence is written down, at
 * `TRIAL_AT_MOST_MS` of talking or of hearing nothing, or when the dialog goes. It asks leave as the microphone
 * does: the sentence before the browser's question, where the browser has not allowed it yet. Its lit line in
 * the dialog is the trial's sign; a sign of the microphone that stands behind the dialog says in its head that
 * the trial listens, for as long as it holds a track (`trialListens`).
 */

export interface TrialState {
  /** `asking`: the sentence before the browser's question stands, with "Go on". */
  phase: 'idle' | 'checking' | 'asking' | 'listening' | 'writing' | 'done' | 'fault'
  /** How loud the microphone is, 0 to 1 in steps of a twentieth. */
  level: number
  words: string
  /** From the moment the sentence was handed over until its words came back. */
  ms: number
  fault: HearingFault | TrialMiss | null
  about: HearingAbout | null
}

interface TrialDeps {
  recogniser: Recogniser
  about(): Promise<HearingAbout | null>
  /** Whether the browser already lets this page use the microphone. */
  allowedBefore(): Promise<boolean>
  now(): number
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
}

interface Trial {
  store: StoreApi<TrialState>
  run(): Promise<void>
  /** "Go on", under the sentence before the browser's question. */
  goOn(): void
  /** Ends the trial and closes its track, whatever it was at. */
  cancel(): void
}

/** The trial holds a track: from the moment the track is asked for until the sentence is written down, a bound ends it or it is cancelled. */
export const trialListens = (state: Pick<TrialState, 'phase'>): boolean => state.phase === 'listening' || state.phase === 'writing'

const IDLE: TrialState = { phase: 'idle', level: 0, words: '', ms: 0, fault: null, about: null }

export function createTrial(deps: TrialDeps): Trial {
  const { recogniser } = deps
  const store = createStore<TrialState>()(() => IDLE)
  const set = (part: Partial<TrialState>): void => store.setState(part)
  const busy = (): boolean => ['checking', 'asking', 'listening', 'writing'].includes(store.getState().phase)
  let timer: unknown = null
  let handed = 0
  /** The sentence before the browser's question stands once in a visit of the page, as the microphone's does. */
  let openedHere = false

  const rest = (): void => {
    if (timer !== null) deps.clearTimeout(timer)
    timer = null
  }
  /** One bound at a time: of waiting for a sentence, then of the sentence. */
  const bound = (then: () => void): void => {
    rest()
    timer = deps.setTimeout(then, TRIAL_AT_MOST_MS)
  }
  const finish = (part: Partial<TrialState>): void => {
    rest()
    set(part)
    recogniser.cancel()
  }
  const silent = (): void => finish({ phase: 'fault', fault: 'silent' })

  const listen = (): void => {
    set({ phase: 'listening' })
    bound(silent)
    recogniser.start({
      onSoFar: () => {},
      onLevel(level) {
        openedHere = true
        const step = Math.round(level * 20) / 20
        if (store.getState().level !== step) set({ level: step })
      },
      onStretch(news) {
        if (news === 'began') bound(() => recogniser.stop())
        // A click or a cough is no sentence: the trial waits for one anew.
        else if (news === 'too-short') bound(silent)
        else if (news === 'writing') {
          handed = deps.now()
          set({ phase: 'writing' })
        } else if (news === 'refused' || news === 'too-many') finish({ phase: 'fault', fault: 'refused' })
      },
      onSettled: (words) => finish({ phase: 'done', words: words.trim(), ms: Math.round(deps.now() - handed) }),
      onFault(fault) {
        rest()
        set({ phase: 'fault', fault })
      },
      onEnd() {
        rest()
        if (busy()) set(IDLE)
      },
    })
  }

  return {
    store,
    async run() {
      if (busy()) return
      set({ ...IDLE, phase: 'checking' })
      const [about, can] = await Promise.all([deps.about(), recogniser.available()])
      if (store.getState().phase !== 'checking') return
      const fault = can !== true ? can : about === null ? 'nothing-answers' : null
      if (fault !== null) return set({ phase: 'fault', fault })
      set({ about })
      const allowed = await deps.allowedBefore()
      if (store.getState().phase !== 'checking') return
      if (allowed || openedHere) return listen()
      set({ phase: 'asking' })
    },
    goOn() {
      if (store.getState().phase === 'asking') listen()
    },
    cancel() {
      rest()
      recogniser.cancel()
      set(IDLE)
    },
  }
}
