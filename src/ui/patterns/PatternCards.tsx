import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { PATTERNS } from '../../patterns/registry'
import { Button } from '../kit'
import { patternCard, referenceCard } from './cards'
import type { Card } from './cards'
import { PatternCardView } from './PatternCardView'
import { chipsOf, underIndustries } from './references'
import type { Narrowed } from './references'
import { useGallery } from './store'
import { useCardKeys } from './useCardKeys'
import { INDUSTRY, NO_REFERENCE, PATTERNS_HEADING, SIZE } from './words'

interface ChipRowProps {
  name: string
  values: readonly string[]
  pressed: string | null
  /** A press on the chip that is pressed lets it go: the row then narrows nothing. */
  onPress: (value: string | null) => void
}

/** The chip an arrow key, Home or End goes to from the one at `at`; null for any other key. */
function chipAfter(key: string, at: number, count: number): number | null {
  if (key === 'ArrowLeft') return Math.max(0, at - 1)
  if (key === 'ArrowRight') return Math.min(count - 1, at + 1)
  if (key === 'Home') return 0
  return key === 'End' ? count - 1 : null
}

/**
 * One row of chips: a press narrows the references to that one, a second press lets them all back. The row is
 * one Tab stop, as the tabs' strip and the cards are: Left, Right, Home and End move among its chips, so the way
 * from the cards back to the tabs is as short with ten industries as with two.
 */
function ChipRow({ name, values, pressed, onPress }: ChipRowProps) {
  const [current, setCurrent] = useState(0)
  const stop = Math.min(current, values.length - 1)
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const to = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ? null : chipAfter(event.key, stop, values.length)
    if (to === null) return
    event.preventDefault()
    event.currentTarget.querySelectorAll<HTMLElement>('.pt-chip')[to]?.focus()
  }
  return (
    <div className="pt-chips" role="group" aria-label={name} onKeyDown={onKeyDown}>
      <span className="pt-chips__name">{name}</span>
      {values.map((value, at) => (
        <Button
          key={value}
          size="sm"
          className="pt-chip"
          tabIndex={at === stop ? 0 : -1}
          aria-pressed={value === pressed}
          onFocus={() => setCurrent(at)}
          onClick={() => onPress(value === pressed ? null : value)}
        >
          {value}
        </Button>
      ))}
    </div>
  )
}

export interface PatternCardsProps {
  /** The key of the card the keyboard comes back to from its questions; null as the tab opens. */
  focusOn: string | null
  onChoose: (card: Card) => void
}

/**
 * The cards of the tab "Patterns": a card for each pattern, then each reference factory under its industry,
 * with two rows of chips above them that are read from the references themselves. While there is no reference
 * the tab says so in one sentence.
 *
 * Keyboard: as the examples' cards. The arrow keys, Home and End move between the cards, across the headings;
 * Enter or Space opens the questions of the one in focus; only one card is a Tab stop.
 */
export function PatternCards({ focusOn, onChoose }: PatternCardsProps) {
  const references = useGallery((s) => s.references)
  // Read anew each time the cards come up, before they are painted: what this browser keeps may have changed since.
  useLayoutEffect(() => useGallery.getState().readReferences(), [])
  const [narrowed, setNarrowed] = useState<Narrowed>({ industry: null, size: null })
  const chips = chipsOf(references.listed)
  const patterns = PATTERNS.map(patternCard)
  const industries = underIndustries(references.listed, narrowed).map(({ industry, listed }) => ({ industry, cards: listed.map(referenceCard) }))
  const cards = [...patterns, ...industries.flatMap((one) => one.cards)]
  const cameFrom = Math.max(0, cards.findIndex((card) => card.key === focusOn))
  const { tabStop, setCurrent, buttons, onKeyDown } = useCardKeys(cards.length, cameFrom)

  // Back from a card's questions: the keyboard is on that card again. Once, as the cards come up: a chip
  // pressed later moves no keyboard.
  const cameBack = useRef(focusOn !== null)
  useEffect(() => {
    if (!cameBack.current) return
    cameBack.current = false
    buttons.current[cameFrom]?.focus()
  }, [buttons, cameFrom])

  const grid = (label: string, of: readonly Card[]) => (
    <div className="ex-grid" role="group" aria-label={label}>
      {of.map((card) => {
        const index = cards.indexOf(card)
        return (
          <PatternCardView
            key={card.key}
            ref={(el) => {
              buttons.current[index] = el
            }}
            card={card}
            tabStop={index === tabStop}
            initialFocus={index === 0}
            onChoose={() => onChoose(card)}
            onFocus={() => setCurrent(index)}
          />
        )
      })}
    </div>
  )

  // One tree whether or not there are references: the cards stay the buttons they are when the list arrives,
  // so the keyboard stays on the card it is on.
  const some = references.listed.length > 0
  return (
    <>
      {some && <ChipRow name={INDUSTRY} values={chips.industries} pressed={narrowed.industry} onPress={(industry) => setNarrowed({ ...narrowed, industry })} />}
      {some && <ChipRow name={SIZE} values={chips.sizes} pressed={narrowed.size} onPress={(size) => setNarrowed({ ...narrowed, size })} />}
      <Refusals of={references.refused} />
      <div className="ex-sections" onKeyDown={onKeyDown}>
        <section className="ex-section" aria-label={PATTERNS_HEADING}>
          {some && <h3 className="ex-section__title">{PATTERNS_HEADING}</h3>}
          {grid(PATTERNS_HEADING, patterns)}
        </section>
        {industries.map(({ industry, cards: under }) => (
          <section key={industry} className="ex-section" aria-label={industry}>
            <h3 className="ex-section__title">{industry}</h3>
            {grid(industry, under)}
          </section>
        ))}
        {!some && <p className="pt-none">{NO_REFERENCE}</p>}
      </div>
    </>
  )
}

/** Why a reference this browser keeps is not shown: for each its name and the reader's sentence. */
function Refusals({ of }: { of: readonly string[] }) {
  return (
    <>
      {of.map((sentence, at) => (
        <p key={at} className="pt-refused" role="note">
          {sentence}
        </p>
      ))}
    </>
  )
}
