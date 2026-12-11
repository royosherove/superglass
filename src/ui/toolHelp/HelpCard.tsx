import { Kbd } from '../kit'
import type { HelpWords } from './words'
import './helpCard.css'

export interface HelpCardProps {
  words: HelpWords
  /** Registry chord of the key that picks the shape up, where it has one: 'R'. */
  shortcut?: string
}

/**
 * True for a card that stands because the keyboard is on its button: the control its bubble describes has the
 * keyboard and shows its focus ring. A card that a pointer at rest raised is none, wherever the keyboard is.
 */
function standsByKeys(card: HTMLElement): boolean {
  const bubble = card.closest('[role="tooltip"]')
  const on = document.activeElement
  return bubble !== null && on !== null && on.getAttribute('aria-describedby') === bubble.id && on.matches(':focus-visible')
}

/** Marks the card as it comes (`data-by-keys`): helpCard.css shows the way by keys on a marked card alone. */
function markByKeys(card: HTMLElement | null): void {
  card?.toggleAttribute('data-by-keys', standsByKeys(card))
}

/**
 * The small card of a button that adds a shape: what the kit's tooltip shows in place of the button's label
 * (`help` of IconButton). What the shape is comes first; how it is added follows, quieter.
 *
 * The button's name says the group, the shape and the presses already, so a screen reader is kept from every
 * line but three: the sentence, what the shape goes with and what its pack is. As the button's description the
 * card says those three alone.
 */
export function HelpCard({ words, shortcut }: HelpCardProps) {
  return (
    <span ref={markByKeys} className="tool-help" data-tool-help="">
      <span className="tool-help__head">
        <span data-help-line="name" aria-hidden="true">
          {words.name}
        </span>
        {shortcut && (
          <span data-help-line="key" aria-hidden="true">
            <Kbd chord={shortcut} />
          </span>
        )}
      </span>
      {words.is && <span data-help-line="is">{words.is}</span>}
      {words.with && <span data-help-line="with">{words.with}</span>}
      <span data-help-line="add" aria-hidden="true">
        {words.add}
      </span>
      {words.more && (
        <span data-help-line="more" aria-hidden="true">
          {words.more}
        </span>
      )}
      {words.pack && <span data-help-line="pack">{words.pack}</span>}
      <span data-help-line="keys" aria-hidden="true">
        {words.keys}
      </span>
    </span>
  )
}
