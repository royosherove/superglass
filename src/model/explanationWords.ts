import { notHandedSays } from '../art/notHandedSays'
import { linkOf, pictureOf } from './explanationRead'
import { linesOf, neighbours, wordsOf, wordsOfRuns } from './explanation'
import type { ExplanationBlock, ExplanationRun } from './types'

/**
 * An explanation's blocks written out for a reader outside the app: as Markdown, as HTML and as plain lines.
 * Pure. THE ONE WRITER of an explanation as words of a document (the design document reads it; a deck's notes
 * and the doors can). The blocks are data and become markup HERE ALONE; every word a person typed goes through
 * the format's own `text`, handed in by whoever owns the format, so that a format has one rule for its marks.
 *
 * A link is kept as a link only where `linkOf` reads an address (http, https, mailto); else its words alone.
 * A picture is itself in HTML (an embedded one that `pictureOf` reads and that an element may be handed:
 * `notHandedSays`) and "(picture: what it shows)" as words. A video is "(video: its name)" in every format: no
 * address of it is written.
 */

/** How a format writes a person's words so that none of them is read as markup. */
type TextWriter = (words: string) => string

interface WordsAsked {
  /** The level an explanation's own heading is written at: one under the heading it stands under. 1 to 6. */
  level: number
  text: TextWriter
}

/** A heading's level kept inside what a page has. */
const levelOf = (level: number): number => Math.min(6, Math.max(1, Math.round(level)))

/** The address a run opens, or null: of a run that names none, or one no reader may follow. */
const hrefOf = (run: ExplanationRun): string | null => (run.link === undefined ? null : (linkOf(run.link)?.href ?? null))

/** A picture or a video as words: the one sentence `wordsOf` says of it. */
const asWords = (block: ExplanationBlock): string => wordsOf([block])

/** Runs side by side that open one address, as one piece: its address (or null) and its runs. */
function byLink(runs: readonly ExplanationRun[]): Array<{ href: string | null; runs: ExplanationRun[] }> {
  return neighbours(runs, 'link').map((group) => ({ href: hrefOf(group[0]), runs: group }))
}

/* ---------------------------------------------------------------- Markdown */

/** A run's words in Markdown: code between backticks where it holds none, else as words; then bold and italic. */
function markdownRun(run: ExplanationRun, text: TextWriter): string {
  if (run.text === '') return ''
  const plainCode = run.code === true && !/[`\n]/.test(run.text)
  let out = plainCode ? `\`${run.text}\`` : text(run.text)
  // A mark hugs its words: Markdown reads "** bold **" as stars.
  const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(out) ?? ['', '', out, '']
  if (core === '') return out
  out = core
  if (run.em === true) out = `*${out}*`
  if (run.strong === true) out = `**${out}**`
  return `${lead}${out}${trail}`
}

function markdownLine(runs: readonly ExplanationRun[], text: TextWriter): string {
  return byLink(runs)
    .map(({ href, runs: group }) => {
      const words = group.map((run) => markdownRun(run, text)).join('')
      // The address is the parser's own spelling (`linkOf`): no space is in it. A bracket and a backslash are each
      // written behind a backslash, so that the link ends where the address ends.
      return href === null || words.trim() === '' ? words : `[${words}](${href.replace(/[\\()]/g, (mark) => `\\${mark}`)})`
    })
    .join('')
}

/** The blocks as Markdown: one piece a block, to be parted by an empty line. */
export function explanationMarkdown(blocks: readonly ExplanationBlock[], { level, text }: WordsAsked): string[] {
  return blocks
    .map((block) => {
      if (block.block === 'picture' || block.block === 'video') return text(asWords(block))
      if (block.block === 'code') return text(block.text)
      if (block.block === 'heading') return `${'#'.repeat(levelOf(level))} ${markdownLine(block.runs, text)}`
      if (block.block === 'list') return block.items.map((item, index) => `${block.ordered ? `${index + 1}.` : '-'} ${markdownLine(item, text)}`).join('\n')
      return markdownLine(block.runs, text)
    })
    .filter((piece) => piece.trim() !== '')
}

/* -------------------------------------------------------------------- HTML */

function htmlRun(run: ExplanationRun, text: TextWriter): string {
  if (run.text === '') return ''
  let out = text(run.text)
  if (run.code === true) out = `<code>${out}</code>`
  if (run.em === true) out = `<em>${out}</em>`
  if (run.strong === true) out = `<strong>${out}</strong>`
  return out
}

function htmlLine(runs: readonly ExplanationRun[], text: TextWriter): string {
  return byLink(runs)
    .map(({ href, runs: group }) => {
      const words = group.map((run) => htmlRun(run, text)).join('')
      return href === null || words === '' ? words : `<a href="${text(href)}">${words}</a>`
    })
    .join('')
}

/**
 * A picture as an element: the embedded picture with what it shows; one that is not there, as its words. The
 * first bytes of an embedded one are asked before it is written, as the page asks them before it shows it: one
 * that no element is handed is left out, and its words are followed by what the page says in its place.
 */
function htmlPicture(block: Extract<ExplanationBlock, { block: 'picture' }>, text: TextWriter): string {
  const src = pictureOf(block.src)
  if (src === null) return `<p>${text(asWords(block))}</p>`
  const leftOut = notHandedSays(src)
  return leftOut === null ? `<p><img src="${src}" alt="${text(block.alt)}"></p>` : `<p>${text(`${asWords(block)} ${leftOut}`)}</p>`
}

/** The blocks as HTML: one element a block. */
export function explanationHtml(blocks: readonly ExplanationBlock[], { level, text }: WordsAsked): string[] {
  return blocks
    .map((block) => {
      if (block.block === 'picture') return htmlPicture(block, text)
      if (block.block === 'video') return `<p>${text(asWords(block))}</p>`
      if (block.block === 'code') return `<p>${text(block.text)}</p>`
      if (block.block === 'heading') return `<h${levelOf(level)}>${htmlLine(block.runs, text)}</h${levelOf(level)}>`
      if (block.block === 'list') {
        const tag = block.ordered ? 'ol' : 'ul'
        return `<${tag}>${block.items.map((item) => `<li>${htmlLine(item, text)}</li>`).join('')}</${tag}>`
      }
      return `<p>${htmlLine(block.runs, text)}</p>`
    })
    .filter((piece) => !/^<(p|h\d)><\/(p|h\d)>$/.test(piece))
}

/* ------------------------------------------------------------- plain lines */

/** The blocks as plain lines, with no mark: a line a paragraph, a heading and a list's item ("- …", "1. …"), a picture and a video as their words, a block of code line by line as its letters. */
export function explanationLines(blocks: readonly ExplanationBlock[]): string[] {
  return blocks
    .flatMap((block) => {
      if (block.block === 'picture' || block.block === 'video') return [asWords(block)]
      if (block.block === 'list') return block.items.map((item, index) => `${block.ordered ? `${index + 1}.` : '-'} ${wordsOfRuns(item)}`)
      return linesOf(block).map(wordsOfRuns)
    })
    .filter((line) => line.trim() !== '')
}
