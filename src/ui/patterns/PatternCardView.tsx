import type { Ref } from 'react'
import { isRefused } from '../../patterns/answers'
import { cardMade } from './cards'
import type { Card } from './cards'
import { Picture } from './Picture'
import { questionCount, signedSays } from './words'

export interface PatternCardViewProps {
  card: Card
  /** Whether Tab stops on this card. One card at a time does; the arrow keys move between them. */
  tabStop: boolean
  /** The card that has the keyboard when the dialog opens on this tab (the kit's dialog looks for the mark this sets). */
  initialFocus: boolean
  onChoose: () => void
  onFocus: () => void
  ref?: Ref<HTMLButtonElement>
}

/** What a card says under its picture: its name, its sentence, and its small lines. */
function textOf(card: Card): { name: string; about: string; lines: string[] } {
  if (card.kind === 'pattern') return { name: card.pattern.name, about: card.pattern.about, lines: [questionCount(card.pattern.questions.length)] }
  const { reference, from } = card.listed
  return { name: reference.name, about: reference.about, lines: [reference.size, signedSays[from](reference.signedBy)] }
}

/**
 * One card of the tab "Patterns", in the examples' own look: the picture of what it makes (a pattern's usual
 * answers, a reference's own), its name, its sentence and what there is to count or to sign.
 */
export function PatternCardView({ card, tabStop, initialFocus, onChoose, onFocus, ref }: PatternCardViewProps) {
  const made = cardMade(card)
  const { name, about, lines } = textOf(card)
  return (
    <button
      ref={ref}
      type="button"
      className="ex-card"
      // A hand-made control: this makes it follow the kit's focus and key rules (docs/ui-kit.md, section 2).
      data-k-control=""
      data-pattern-card={card.key}
      data-autofocus={initialFocus ? '' : undefined}
      tabIndex={tabStop ? 0 : -1}
      onClick={onChoose}
      onFocus={onFocus}
    >
      <Picture doc={isRefused(made) ? undefined : made.doc} className="ex-card__thumb" />
      <span className="ex-card__text">
        <span className="ex-card__name">{name}</span>
        <span className="ex-card__desc">{about}</span>
        {lines.map((line) => (
          <span key={line} className="ex-card__meta">
            {line}
          </span>
        ))}
      </span>
    </button>
  )
}
