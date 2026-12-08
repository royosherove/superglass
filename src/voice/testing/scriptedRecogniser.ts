import type { HearingFault, Recogniser, RecogniserEvents, StretchNews } from '../recogniser'

/** The hand a test plays the recogniser with, and what was asked of it. */
interface Script {
  /** What `available()` answers next. */
  answers: true | HearingFault
  soFar(words: string): void
  /** A stretch from its beginning to its words: `began`, `writing`, then the words. */
  say(words: string): void
  settled(words: string): void
  level(level: number): void
  news(news: StretchNews): void
  /** A fault that ends listening: the fault, then the end. */
  fault(fault: HearingFault): void
  /** How often each was called. */
  started: number
  stopped: number
  cancelled: number
}

/** A recogniser that hears nothing by itself: a test says what it heard. Never part of the app. */
export function scriptedRecogniser(): { recogniser: Recogniser; hear: Script } {
  let events: RecogniserEvents | null = null
  const hear: Script = {
    answers: true,
    started: 0,
    stopped: 0,
    cancelled: 0,
    soFar: (words) => events?.onSoFar(words),
    say(words) {
      events?.onStretch('began')
      events?.onStretch('writing')
      events?.onSettled(words)
    },
    settled: (words) => events?.onSettled(words),
    level: (level) => events?.onLevel(level),
    news: (news) => events?.onStretch(news),
    fault(fault) {
      const told = events
      events = null
      told?.onFault(fault)
      told?.onEnd()
    },
  }
  const recogniser: Recogniser = {
    about: { id: 'scripted', soundGoes: 'stays-here', wordsAsSpoken: true },
    available: async () => hear.answers,
    start(to) {
      hear.started += 1
      events = to
    },
    stop() {
      hear.stopped += 1
    },
    cancel() {
      hear.cancelled += 1
      const told = events
      events = null
      told?.onEnd()
    },
  }
  return { recogniser, hear }
}
