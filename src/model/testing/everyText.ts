/**
 * Every text of up to `most` letters of an alphabet, one in a thousand also many times over: longer than a field
 * keeps, and than the block that a cleaning in one walk writes into. Answers how many texts of the alphabet there are.
 */
export function everyText(alphabet: readonly string[], most: number, hold: (text: string) => void): number {
  let texts = 0
  const grow = (text: string, letters: number): void => {
    texts += 1
    hold(text)
    if (texts % 1_000 === 0) hold(text.repeat(3_000))
    if (letters < most) for (const letter of alphabet) grow(text + letter, letters + 1)
  }
  grow('', 0)
  return texts
}

/** The first sixty units of a text by their numbers: how a row names a text that no page can show. */
export const inNumbers = (text: string): string => Array.from({ length: Math.min(text.length, 60) }, (_, at) => text.charCodeAt(at).toString(16)).join(' ')
