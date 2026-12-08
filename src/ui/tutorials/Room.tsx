import { Check } from 'lucide-react'
import type { Tutorial } from '../../tutorials/types'
import { Words } from './Card'

/**
 * The room of a tutorial's longest task. The card's words change from task to task, and with them how tall the
 * card would be; its foot, with the buttons a person presses again and again, must stand still. So the words of
 * every task are laid out here unseen, as the card shows them while that task is in hand (the line of the task
 * before it, ticked, and its own sentence), each in the very cell of the card the words in hand stand in
 * (./tutorials.css). That cell is as tall as the longest of them at whatever width the card has, with nothing
 * measured by script: within a tutorial the card has one height, the room of its longest task and no more (the
 * tutorial's last words, once it has ended, take what they take).
 *
 * Nothing of it is for a person or a script: it is hidden from the eye, the pointer, the keyboard and a screen
 * reader, and it wears none of the marks the card's own words are found by (`data-tutorial-…`).
 */
export function Room({ tutorial }: { tutorial: Tutorial }) {
  return tutorial.tasks.map(({ id, say }, at) => {
    const before = at > 0 ? tutorial.tasks[at - 1].then : undefined
    return (
      <div key={id} className="tutorial-card__room" aria-hidden="true" inert>
        {before !== undefined && (
          <p className="tutorial-card__then">
            <Check className="tutorial-card__tick" />
            <span>
              <Words text={before} />
            </span>
          </p>
        )}
        <p className="tutorial-card__say">
          <Words text={say} />
        </p>
      </div>
    )
  })
}
