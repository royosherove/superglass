/*
 * The server's own log, kept within a bound whatever is asked of the server. A line that was written within the
 * last span is not written again, and no more than `LOG_LINES_MOST` different lines are written within a span.
 * What is left out is counted, and the count stands at the end of the next line that is written.
 */

/** How long a line that was written is not written again, in milliseconds. */
export const LOG_SPAN_MS = 60_000

/** The most lines that are remembered at a time, and so the most that are written within a span. */
export const LOG_LINES_MOST = 100

/**
 * A logger of such lines, for the lines that a caller can bring about as often as it asks; over a clock of
 * milliseconds that never goes back. A server has its own, and so has its exporter.
 */
export function logWithinSpan(clock: () => number = () => performance.now()): (line: string) => void {
  /** When each remembered line was written, the one written longest ago first. */
  const written = new Map<string, number>()
  let leftOut = 0
  return (line) => {
    const now = clock()
    // A line leaves when its span is over, the oldest first: nothing else leaves.
    for (const [old, at] of written) {
      if (now - at < LOG_SPAN_MS) break
      written.delete(old)
    }
    if (written.has(line) || written.size >= LOG_LINES_MOST) {
      leftOut += 1
      return
    }
    written.set(line, now)
    console.error(leftOut === 0 ? line : `${line} (${leftOut.toLocaleString('en-US')} ${leftOut === 1 ? 'line' : 'lines'} left out before this one)`)
    leftOut = 0
  }
}
