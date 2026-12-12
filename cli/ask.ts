import { closeSync, constants, openSync, readSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import type { Interface } from 'node:readline/promises'

/** The most that is read away of what a terminal holds when a question is asked, in bytes. */
const TYPED_AHEAD_MOST = 65_536

/**
 * Reads away what the terminal of standard input holds: it was typed before the question was asked, and is
 * nobody's answer. The terminal is opened a second time so that reading it never waits; no program is started
 * and nothing is written. False where it holds more than is read away, and where a read of it hands nothing:
 * the input ended before the question. A terminal that is not read by lines and hands nothing while nobody
 * types (VMIN 0) counts as ended too: the question is shown and the answer is no at once, never a yes. Where
 * a system cannot open it so (only Linux has this path), nothing is read away.
 */
function typedAheadIsGone(): boolean {
  let terminal: number | undefined
  try {
    terminal = openSync('/proc/self/fd/0', constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOCTTY)
    const held = Buffer.alloc(4096)
    let gone = 0
    // A read that would wait throws: the terminal holds nothing more. A read of nothing is the end of input.
    for (let more = -1; more !== 0 && gone <= TYPED_AHEAD_MOST; gone += more) more = readSync(terminal, held)
    return false
  } catch {
    return true
  } finally {
    if (terminal !== undefined) closeSync(terminal)
  }
}

/**
 * One line that a person types at the keyboard after this is called, without its line break; empty where the
 * input ends before the line does (Ctrl+D, a terminal that closes, an end that came before the question) and
 * where more was typed ahead than is read away. Standard input is read to the end of that line and no further.
 */
export async function typedLine(): Promise<string> {
  if (process.stdin.isTTY && !typedAheadIsGone()) return ''
  const input = process.stdin
  let keyboard: Interface | undefined
  let ended = (): void => {}
  try {
    return await new Promise<string>((resolve) => {
      ended = () => resolve('')
      // Heard before the reader of lines hears it: that reader hands what the end of input cut short as a line.
      input.once('end', ended)
      keyboard = createInterface({ input })
      keyboard.once('line', resolve)
      keyboard.once('close', ended)
    })
  } finally {
    input.off('end', ended)
    keyboard?.close()
  }
}
