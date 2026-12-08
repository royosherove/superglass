import { ONE_PIECE } from '../words/shellNames'
import type { Storyboard, StoryFrame } from './types'

/**
 * The script of a story (docs/design/ai-factory-spec.md, 9.9, "Text"): the story as a numbered list in
 * Markdown, for a document or a mail. Made from the storyboard and nothing else, so it says what the slides
 * and the clip show.
 *
 *   # A chat message becomes a release
 *   One request, from a chat message to production. Watch what it becomes and who touches it.
 *   One piece of work: Dark mode for the dashboard. Starts Monday 09:00 at Chat message.
 *
 *   1. **Someone asks.** Someone in product wants dark mode for the dashboard, and says so in chat.
 *   2. **Through Slack.** The message goes through Slack. A request is now in the factory. (Chat message to Slack)
 *
 *   How it went: done in 33 min, $0.54, no person touched it.
 */

/**
 * Words as Markdown shows them unchanged, on one line: a star, a backtick, an angle bracket or an underscore at
 * the edge of a word would be read as a mark, and so would a line that opens with one. A square bracket would
 * open a link or a picture ("[the docs](http://…)"), and an ampersand that opens an entity would be read as the
 * character it names ("&amp;" as "&"): both stay as they were typed.
 */
function plain(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\*`<[]/g, '\\$&')
    .replace(/&(?=#?\w+;)/g, '\\&')
    .replace(/(?<![A-Za-z0-9])_|_(?![A-Za-z0-9])/g, '\\_')
    .replace(/^[#>+-]/, '\\$&')
}

/**
 * A line of words whose opening would be read as the start of a block. A number and a full stop or a bracket
 * ("2027. The year of the agents.") would be the first item of a numbered list, and the stops under it more of
 * that list: the mark after the number is kept as a mark of the sentence; a number with no space after its mark
 * ("3.5 days") opens no list. Three tildes would open a block of code that runs to the end of the script.
 */
function asLine(words: string): string {
  return words.replace(/^(\d{1,9})([.)])(?= |$)/, '$1\\$2').replace(/^~{3,}/, '\\$&')
}

/** With a full stop, unless it ends a sentence already. */
function stopped(text: string): string {
  return text === '' || /[.!?…:]$/.test(text) ? text : `${text}.`
}

/**
 * A step: its number, its title in bold, its caption, and the hop in words. Where the caption opens with the
 * words of the title they are said once: in bold where they stand ("**Green.** A reviewer agent takes the first
 * pass."), and plainly where the title is no more than the caption, or its first words, again.
 */
function stepLine(frame: StoryFrame, fallback: number): string {
  const say = plain(frame.say)
  const title = plain(frame.title)
  const opening = title.replace(/…$/, '')
  const rest = say.slice(opening.length)
  const opens = opening !== '' && say.startsWith(opening) && !/^[A-Za-z0-9]/.test(rest)
  const parts: string[] = []
  if (opens && (title !== opening || /^[.!?…]*$/.test(rest))) {
    parts.push(say)
  } else if (opens) {
    const mark = /^[.!?:,;…]+/.exec(rest)?.[0] ?? ''
    parts.push(`**${opening}${mark}**${rest.slice(mark.length)}`)
  } else {
    if (title !== '') parts.push(`**${stopped(title)}**`)
    if (say !== '') parts.push(say)
  }
  const moves = plain(frame.moves)
  if (moves !== '') parts.push(`(${moves})`)
  return `${frame.number ?? fallback}. ${asLine(parts.join(' '))}`.trimEnd()
}

/**
 * The story as Markdown: its name, what it shows, the lead and where it starts; the stops; how it went. The
 * lead is the board's, where it starts is the line of facts of the title frame; a sentence the board does not
 * have is left out, and so is the line when it has neither (a tour has no lead and nothing that starts).
 */
export function storyScript(board: Storyboard): string {
  const head = [`# ${plain(board.name) || 'Story'}`]
  const about = plain(board.about)
  if (about !== '') head.push(asLine(about))
  const lead = plain(board.lead)
  const starts = plain(board.frames.find((frame) => frame.kind === 'title')?.facts ?? '')
  const entering = [lead !== '' ? `${ONE_PIECE}: ${stopped(lead)}` : '', stopped(starts)].filter((part) => part !== '')
  if (entering.length > 0) head.push(asLine(entering.join(' ')))

  const steps = board.frames.filter((frame) => frame.kind === 'step').map((frame, index) => stepLine(frame, index + 1))
  const ended = plain(board.endLine)
  // Each part is a paragraph of its own: a line straight under a list would be read as more of its last item.
  const parts = [head.join('\n'), steps.join('\n'), ended !== '' ? `How it went: ${stopped(ended)}` : '']
  return `${parts.filter((part) => part !== '').join('\n\n')}\n`
}
