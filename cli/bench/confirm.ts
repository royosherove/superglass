import { createInterface } from 'node:readline/promises'
import type { Io } from '../io'

/**
 * Whether the person says yes to a question, which is put on standard error so that the result alone is on
 * standard output. At a keyboard one line is read; from a pipe, everything (`echo y | superglass agent bench …`).
 */
export async function confirmed(question: string, io: Io): Promise<boolean> {
  io.err(`${question} Go on? Type y and Enter (anything else: nothing is asked).`)
  const answer = process.stdin.isTTY ? await typedLine() : await io.readStdin()
  return answer.trim().toLowerCase() === 'y'
}

async function typedLine(): Promise<string> {
  const keyboard = createInterface({ input: process.stdin })
  try {
    return await keyboard.question('')
  } finally {
    keyboard.close()
  }
}
