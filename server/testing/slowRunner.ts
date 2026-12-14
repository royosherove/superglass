/**
 * How long a test of the Node side waits for another process, a socket or a file.
 */

// Another process, a socket or a file answers later on a shared runner than the second a wait has by itself: a wait that gets its answer is as quick as before.
export const SLOW_RUNNER = { timeout: 20_000, interval: 50 }

/** What a test says where no answer came within the bound. */
export const NO_ANSWER = `no answer within ${SLOW_RUNNER.timeout / 1000} seconds`

/** The answer, or `late` where none has come within the bound. The timer goes once either has come: it holds no run open. */
export function answerOr<T, const L>(answer: Promise<T>, late: L): Promise<T | L> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const tooLate = new Promise<L>((resolve) => {
    timer = setTimeout(resolve, SLOW_RUNNER.timeout, late)
  })
  return Promise.race([answer, tooLate]).finally(() => clearTimeout(timer))
}
