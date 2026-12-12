import { createInterface } from 'node:readline/promises'
import type { Interface } from 'node:readline/promises'

/**
 * One line that a person types at the keyboard, without its line break; empty where the input ends before the
 * line does (Ctrl+D, a terminal that closes). Standard input is read to the end of that line and no further.
 */
export async function typedLine(): Promise<string> {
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
