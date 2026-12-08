import { useEffect, useMemo, useRef } from 'react'
import { usualAnswers } from '../../patterns/answers'
import { NOTHING_TO_FIX } from '../../patterns/words'
import { Button, cx } from '../kit'
import { tabbables } from '../kit/focus'
import { patternOf, whatOf } from './cards'
import { rowsOf, withAnswer, withTick } from './form'
import { MAKE_BUTTON } from './make'
import { Picture } from './Picture'
import { QuestionRow } from './QuestionRow'
import { useGallery } from './store'
import type { Asked } from './store'
import { useSaid } from './useSaid'
import { CHANGE_FIGURES, NO_PICTURE, SIGNERS_WORDS, signedSays, USUAL_ANSWERS } from './words'

/** What a reference says of itself above its questions: who signed it, and their notes to the letter. */
function SignersNotes({ asked }: { asked: Asked }) {
  if (asked.card.kind !== 'reference') return null
  const { reference, from } = asked.card.listed
  return (
    <section className="pt-notes" aria-labelledby="pt-notes-title">
      <p className="pt-notes__signed">{`${reference.industry}, ${reference.size}. ${signedSays[from](reference.signedBy)}.`}</p>
      <h4 id="pt-notes-title" className="pt-notes__title">
        {SIGNERS_WORDS}
      </h4>
      {reference.notes.map((note, at) => (
        <p key={at} className="pt-notes__note">
          {note}
        </p>
      ))}
    </section>
  )
}

/**
 * The questions of a card beside the picture of what the answers make. Left: each question as a row, in the
 * pattern's order, and at the foot the figures the verdict stands on. Right: the drawing of the answers, drawn
 * again a rest of the keys after each one, and under it what is to fix, the verdict of its load and what the
 * last answer changed. Every drawing and every sentence is the model's. A reference's notes stand in the
 * questions' place when it asks none; beside its questions they stand under the picture's lines, where a window
 * 720 high has the room, so that the name, the questions, the picture and its lines are whole on the screen.
 */
export function PatternQuestions({ asked }: { asked: Asked }) {
  const { card, given } = asked
  const answer = useGallery((s) => s.answer)
  const pattern = patternOf(card)
  const what = useMemo(() => whatOf(card, given), [card, given])
  const said = useSaid(what)
  const rows = useMemo(() => (pattern ? rowsOf(pattern, given) : []), [pattern, given])
  const root = useRef<HTMLDivElement>(null)

  // The keyboard starts in the first question; on a reference, whose questions are answered, on the button that makes it.
  useEffect(() => {
    // The cards may have been scrolled: the questions open at their head, with the tabs above them on the screen.
    for (let box = root.current?.parentElement; box && box.getAttribute('role') !== 'dialog'; box = box.parentElement) box.scrollTop = 0
    const firstRow = root.current?.querySelector<HTMLElement>('.pt-row')
    const start = card.kind === 'pattern' && firstRow ? tabbables(firstRow)[0] : document.querySelector<HTMLElement>(`[${MAKE_BUTTON}]`)
    start?.focus()
  }, [card])

  const { made } = said
  return (
    <div ref={root} className="pt-questions">
      <div className="pt-ask">
        <header className="pt-ask__head">
          <h3 className="pt-ask__name">{card.kind === 'pattern' ? card.pattern.name : card.listed.reference.name}</h3>
          {card.kind === 'pattern' && (
            <Button size="sm" onClick={() => answer(usualAnswers(card.pattern))}>
              {USUAL_ANSWERS}
            </Button>
          )}
        </header>
        {!pattern && <SignersNotes asked={asked} />}
        {rows.map((row) => (
          <QuestionRow
            key={row.id}
            row={row}
            onAnswer={(one) => answer(withAnswer(given, row.id, one))}
            onTick={(choice, ticked) => row.kind === 'several' && answer(withTick(given, row, choice, ticked))}
          />
        ))}
        {made && <p className="pt-stands">{`${made.standsOn} ${CHANGE_FIGURES}`}</p>}
      </div>
      <div className="pt-shows">
        <Picture doc={made?.doc} className="pt-picture" behind={said.behind} whenNone={NO_PICTURE} />
        {/* The lines are of the picture above them: while a new one is on its way they wait with it. */}
        <div className={cx('pt-lines', said.behind && 'pt-behind')} aria-live="polite">
          {made === null && <p className="pt-refused">{said.refused}</p>}
          {made && (made.toFix.length === 0 ? <p data-line="fix">{NOTHING_TO_FIX}</p> : made.toFix.map((one) => <p key={one} data-line="fix">{one}</p>))}
          {made && <p data-line="verdict">{made.verdict}</p>}
          {said.changed !== null && <p data-line="changed">{said.changed}</p>}
        </div>
        {pattern && <SignersNotes asked={asked} />}
      </div>
    </div>
  )
}
