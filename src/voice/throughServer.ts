import { atSampleRate, wavOf } from './wav'
import { LEAD_IN_MS, levelOf, stretchEdges, WAITING_AT_MOST } from './pause'
import type { HearingFault, Recogniser, RecogniserEvents } from './recogniser'

/** A microphone as this way needs it: frames of samples while it is open. The browser's is ./microphone.ts. */
export interface Microphone {
  /** Why no microphone can be opened in this page, without asking anything of the browser; null when one may. */
  cannot(): HearingFault | null
  /** Opens a track. Resolves to the way to close every track, or to why none opened. `onLost`: a track ended by itself. */
  open(onFrame: (samples: Float32Array, rate: number) => void, onLost: () => void): Promise<(() => void) | HearingFault>
}

/** What the app's server answered to one stretch. */
export type Heard = { text: string } | { wait: number } | 'refused' | 'nothing-answers'

/** The app's own server, which passes a stretch to Whisper: the page never calls a Whisper program itself. */
export interface HearingServer {
  /** Whether a recogniser answers behind the server now. */
  answers(): Promise<boolean>
  hear(wav: Uint8Array): Promise<Heard>
}

interface ThroughServerDeps {
  microphone: Microphone
  server: HearingServer
  now: () => number
  /** Calls `then` after `ms`: the wait the server asked for before a stretch is handed again. */
  later: (then: () => void, ms: number) => void
}

/**
 * Whisper through the app's own server. The microphone's level says where a stretch begins and ends
 * (./pause.ts); each stretch is handed to the server as one WAV, ONE AT A TIME AND IN ORDER, and its words come
 * back when the person has paused: Whisper writes nothing down while a person speaks. A stretch the server asks
 * to wait for is handed once more and then dropped; only "nothing answers" and a lost microphone end listening.
 */
export function throughServer({ microphone, server, now, later }: ThroughServerDeps): Recogniser {
  let session = 0
  let close: (() => void) | null = null
  let events: RecogniserEvents | null = null
  /** Of the listening that is on: closes the track and ends once what was said is written down. */
  let settle: (() => void) | null = null

  /** Closes every track, forgets what was heard and not settled, and says that listening ended. */
  const end = (): void => {
    session += 1
    settle = null
    close?.()
    close = null
    const told = events
    events = null
    told?.onEnd()
  }

  return {
    about: { id: 'whisper', soundGoes: 'app-server', wordsAsSpoken: false },

    async available() {
      const fault = microphone.cannot()
      if (fault) return fault
      return (await server.answers()) ? true : 'nothing-answers'
    },

    start(to: RecogniserEvents) {
      events = to
      const mine = ++session
      const live = (): boolean => mine === session
      const edges = stretchEdges()
      /** The frames of the stretch being spoken, and before it the last `LEAD_IN_MS` of quiet. */
      let frames: Float32Array[] = []
      let rate = 0
      const waiting: Uint8Array[] = []
      let handing = false
      /** A stretch was cut and the quiet that ends it has not come. */
      let noPause = false
      /** `stop()` was asked: no more sound is taken, and listening ends when nothing waits to be written down. */
      let stopping = false

      const failed = (fault: HearingFault): void => {
        if (!live()) return
        to.onFault(fault)
        end()
      }

      const hand = async (again = false): Promise<void> => {
        if (handing && !again) return
        const wav = waiting[0]
        if (wav === undefined) return
        handing = true
        if (!again) to.onStretch('writing')
        const heard = await server.hear(wav)
        if (!live()) return
        if (heard === 'nothing-answers') return failed('nothing-answers')
        if (typeof heard === 'object' && 'wait' in heard && !again) return later(() => live() && void hand(true), heard.wait)
        waiting.shift()
        handing = false
        if (typeof heard === 'object' && 'text' in heard) to.onSettled(heard.text)
        else to.onStretch('refused')
        if (stopping && live() && waiting.length === 0) return end()
        void hand()
      }

      const handOver = (): void => {
        const samples = new Float32Array(frames.reduce((n, frame) => n + frame.length, 0))
        let at = 0
        for (const frame of frames) {
          samples.set(frame, at)
          at += frame.length
        }
        frames = []
        if (waiting.length - (handing ? 1 : 0) >= WAITING_AT_MOST) return to.onStretch('too-many')
        waiting.push(wavOf(atSampleRate(samples, rate)))
        void hand()
      }

      const leadIn = (): void => {
        let kept = 0
        const keep = (LEAD_IN_MS / 1000) * rate
        let from = frames.length
        while (from > 0 && kept < keep) kept += frames[--from].length
        frames = frames.slice(from)
      }

      const heardFrame = (samples: Float32Array, at: number): void => {
          if (!live() || stopping) return
          rate = at
          frames.push(samples)
          const level = levelOf(samples)
          to.onLevel(Math.min(1, level))
          const edge = edges.hear(level, now())
          if (edge === null) {
            if (!edges.speaking()) leadIn()
          } else if (edge === 'began') to.onStretch('began')
          else if (edge === 'too-short') {
            frames = []
            to.onStretch('too-short')
          } else if (edge === 'ended') {
            if (noPause) to.onStretch('paused')
            noPause = false
            handOver()
          } else {
            handOver()
            // No pause came: the first part is on its way and the next begins in the same sample.
            noPause = true
            to.onStretch(edge)
            to.onStretch('began')
          }
      }

      settle = () => {
        stopping = true
        close?.()
        close = null
        if (edges.speaking()) handOver()
        if (waiting.length === 0) end()
      }

      void microphone.open(heardFrame, () => failed('no-leave')).then((opened) => {
        if (typeof opened !== 'function') return failed(opened)
        if (live()) close = opened
        else opened()
      })
    },

    stop() {
      settle?.()
    },

    cancel() {
      end()
    },
  }
}
