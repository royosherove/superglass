const BACKTICK = '`'.charCodeAt(0)

/** A fence is three backticks at the least. */
const SHORTEST_FENCE = 3

/** The longest run of backticks anywhere in a text, counted in one walk. */
function longestRunOfBackticks(text: string): number {
  let longest = 0
  let run = 0
  for (let at = 0; at < text.length; at++) {
    run = text.charCodeAt(at) === BACKTICK ? run + 1 : 0
    if (run > longest) longest = run
  }
  return longest
}

/**
 * A text as a Markdown file that is one fenced block of plain text: a first line of backticks and the word
 * `text`, the text to the letter, a last line of the same backticks. A reader of Markdown shows every line as
 * it is written and reads no word of it as Markdown or as markup.
 *
 * The fence is one backtick longer than the longest run of them in the text, so no line of the text can close
 * the block: a closing line is a run at least as long as the opening one. The text ends in a line break before
 * the closing line (one is added where the text does not end in one) and the file ends in one.
 */
export function asPlainBlock(text: string): string {
  const fence = '`'.repeat(Math.max(SHORTEST_FENCE, longestRunOfBackticks(text) + 1))
  const ended = text === '' || text.endsWith('\n') ? text : `${text}\n`
  return `${fence}text\n${ended}${fence}\n`
}
