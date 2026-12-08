import { useEffect, useState } from 'react'
import './patterns.css'
import { questionKeys } from './keys'
import { PatternCards } from './PatternCards'
import { PatternQuestions } from './PatternQuestions'
import { useGallery } from './store'

/**
 * The tab "Patterns" of the Examples dialog (a gallery of reference factories by industry and size, each
 * with parameters to set): the cards, and in their place the questions of the
 * card that was chosen, beside a picture that follows each answer.
 */
export function PatternsTab() {
  const asked = useGallery((s) => s.asked)
  /** The card whose questions were opened last: where the keyboard comes back to. */
  const [cameFrom, setCameFrom] = useState<string | null>(null)

  // The dialog closed, or the other tab came in front: the next time the cards are shown.
  useEffect(() => () => useGallery.getState().back(), [])

  if (asked) {
    return (
      <div className="pt" {...questionKeys}>
        <PatternQuestions asked={asked} />
      </div>
    )
  }
  return (
    <PatternCards
      focusOn={cameFrom}
      onChoose={(card) => {
        setCameFrom(card.key)
        useGallery.getState().ask(card)
      }}
    />
  )
}
