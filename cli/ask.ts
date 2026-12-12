import { createInterface } from 'node:readline/promises'

/**
 * One line that a person types at the keyboard, without its line break; empty where the input ends before a
 * line (Ctrl+D, a terminal that closes). Standard input is read to the end of that line and no further.
 */
export async function typedLine(): Promise<string> {
  const keyboard = createInterface({ input: process.stdin })
  try {
    return await new Promise<string>((resolve) => {
      keyboard.once('line', resolve)
      keyboard.once('close', () => resolve(''))
    })
  } finally {
    keyboard.close()
  }
}
