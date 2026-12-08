import { Button, Kbd } from '../../kit'
import { setRunsAsFactory } from './actions'
import { CARD_SAYS, CARD_TITLE, RUN_IT } from './words'
import './picture.css'

/**
 * The one card of the views that run (Simulate, Bottleneck, Observe) while the drawing is marked as not meant
 * to run as a factory: why the view rests, and the button that takes the mark off (one Undo step, said beside it).
 */
export function RestCard() {
  return (
    <section className="factory-rest" data-testid="factory-rest" aria-label={CARD_TITLE}>
      <h2 className="factory-rest__title">{CARD_TITLE}</h2>
      <p className="factory-rest__says">{CARD_SAYS}</p>
      <Button variant="primary" data-testid="factory-rest-run" onClick={() => setRunsAsFactory(true)}>
        {RUN_IT}
      </Button>
      <p className="factory-rest__undo">
        Undo puts the mark back: <Kbd chord="Mod+Z" />
      </p>
    </section>
  )
}
