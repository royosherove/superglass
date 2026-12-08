import { Flag } from 'lucide-react'
import { memo } from 'react'
import type { CSSProperties } from 'react'
import type { StepRow } from '../../../factory/story/facts'
import { formatSpan, outcomeWords } from '../../../factory/words'
import { stopOf } from '../../../factory/words/stops'
import type { StopWords } from '../../../factory/words/stops'
import { TONE_COLORS } from '../../../model/factory'
import { cx } from '../../kit'

/**
 * One card of the storyboard (docs/design/ai-factory-story.md, 3.6): a stop as the dock shows it. The number,
 * and a flag when the step cannot happen; the title; the caption, in a tall dock; the outcome the step leaves on
 * and the lap; when it starts and how long the visit it leads to takes. What a low dock leaves out is left out
 * by the style sheet, which goes by the dock's height as it is on screen.
 *
 * A stop that tells several steps together (the specification's 4.6) is one card: the title and the caption are
 * the first step's, and a small "+2" beside the number says how many more steps it tells, with their names in
 * its tooltip and in what the card is read as.
 *
 * A card never holds the keyboard and hears no click and no key: the list hears them for all of the cards
 * (StoryDock), finds the card by `data-index`, the index of its beat, and names the card on the stage as its
 * active option by `id`. The one thing a card hears itself is the pointer coming onto its title (`wholeWhenCut`).
 */
export interface StepCardProps {
  /** The element's id: what the list's `aria-activedescendant` names. */
  id: string
  row: StepRow
  /** How many steps there are. */
  count: number
  /** What a card is called: a step of a story, a stop of the work's own path (`stopWords`). */
  stop: StopWords
  /** It is the step on the stage. */
  lit: boolean
}

/**
 * "Step 19 of 27: A pull request. Two layers down, the request has become a pull request." For a step that
 * cannot happen, the sentence that says why comes last, as it is written: it names the step itself ("Step 9
 * cannot happen: it starts at…"), so nothing is put before it.
 */
function stepLabel(row: StepRow, count: number, stop: StopWords): string {
  const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`)
  const title = row.title.trim()
  const say = row.say.trim()
  const words = [title, say === title ? '' : say, toldWith(row), row.problem?.trim() ?? ''].filter((text) => text !== '').map(sentence)
  return `${stopOf(stop, row.number, count)}${words.length > 0 ? `: ${words.join(' ')}` : ''}`
}

/**
 * "Told with one more step: Post to the conversation": the steps a stop tells after its first, by what the row
 * calls each (its title, else its hop in words). Nothing for a stop that tells one step.
 */
function toldWith(row: StepRow): string {
  const more = row.folded.length
  if (more === 0) return ''
  const names = row.folded.map((step) => step.title.trim()).filter((name) => name !== '')
  const count = more === 1 ? 'one more step' : `${more} more steps`
  return names.length > 0 ? `Told with ${count}: ${names.join(', ')}` : `Told with ${count}`
}

/**
 * A card keeps its size: a title too long for its two lines is cut short with an ellipsis. With the pointer on
 * such a title it is shown whole (the browser's own tooltip), as the Story tab's list shows a row's and the title
 * card the story's name; a title that fits says nothing twice. Over the title the browser shows the title's
 * tooltip in place of the card's, so what the card says (why the step cannot happen, or which steps it tells
 * together) comes after the title there, on a line of its own.
 */
function wholeWhenCut(title: HTMLElement, whole: string, card: string | undefined): void {
  // What a browser measures of two lines that do not hold the words; a pixel of rounding is not a third line.
  const cut = title.scrollHeight > title.clientHeight + 1 || title.scrollWidth > title.clientWidth + 1
  if (cut) title.title = card === undefined ? whole : `${whole}\n${card}`
  else title.removeAttribute('title')
}

export const StepCard = memo(function StepCard({ id, row, count, stop, lit }: StepCardProps) {
  const { facts } = row
  const toned = row.tone !== 'plain'
  const took = facts.took > 0 ? formatSpan(facts.took) : null
  const more = toldWith(row)
  // Why it cannot happen comes first; else which steps it tells together.
  const says = row.problem ?? (more === '' ? undefined : more)
  return (
    <div
      id={id}
      role="option"
      aria-selected={lit}
      aria-label={stepLabel(row, count, stop)}
      className={cx('story-card', lit && 'is-lit', row.problem !== null && 'is-impossible')}
      data-index={row.index}
      data-tone={toned ? row.tone : undefined}
      style={toned ? ({ '--tone': TONE_COLORS[row.tone] } as CSSProperties) : undefined}
      title={says}
    >
      <span className="story-card__head">
        <span className="story-card__number">{row.number}</span>
        {more !== '' && (
          <span className="story-card__more" aria-hidden="true" data-testid="step-more">
            +{row.folded.length}
          </span>
        )}
        {row.problem !== null && <Flag className="story-card__flag" aria-hidden="true" data-testid="step-flag" />}
      </span>
      <span className="story-card__title" onPointerEnter={(e) => wholeWhenCut(e.currentTarget, row.title, says)}>
        {row.title}
      </span>
      {row.say.trim() !== '' && <span className="story-card__say">{row.say}</span>}
      {(facts.outcome !== '' || facts.lap > 1) && (
        <span className="story-card__chips">
          {facts.outcome !== '' && (
            <span className="story-chip" data-tone={facts.tone} style={{ '--tone': TONE_COLORS[facts.tone] } as CSSProperties}>
              <span className="story-chip__dot" aria-hidden="true" />
              <span className="story-chip__word">{outcomeWords(facts.outcome)}</span>
            </span>
          )}
          {facts.lap > 1 && <span className="story-chip story-chip--lap">lap {facts.lap}</span>}
        </span>
      )}
      <span className="story-card__when">
        <span>{facts.clock}</span>
        {took !== null && <span>{took}</span>}
      </span>
    </div>
  )
})

/** The narrow card before the first step: the story's name. It stands for the start, before step 1. `stop`: what the cards after it are called. */
export const TitleCard = memo(function TitleCard({ id, name, steps, stop, lit }: { id: string; name: string; steps: number; stop: StopWords; lit: boolean }) {
  const said = name.trim() || 'Untitled'
  return (
    <div
      id={id}
      role="option"
      aria-selected={lit}
      aria-label={steps > 0 ? `The start, before ${stop.one} 1 of ${steps}: ${said}` : `The start: ${said}`}
      className={cx('story-card', 'story-card--title', lit && 'is-lit')}
      data-index={-1}
      title={said}
    >
      <span className="story-card__head">Title</span>
      <span className="story-card__title">{said}</span>
    </div>
  )
})
