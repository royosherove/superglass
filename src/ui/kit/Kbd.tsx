import { Fragment } from 'react'
import type { ReactNode } from 'react'
import { chordTokens } from '../../commands/registry'
import { cx } from './cx'

export interface KbdProps {
  /** A registry chord: 'Mod+E', 'Shift+Mod+Z', 'V', 'Space'. */
  chord: string
  className?: string
}

/**
 * The four arrow keys are DRAWN on their caps, ten units across. A text font draws "←" as low as its hyphen
 * (7 by 4 px of ink in the cap's font, where a letter is 8 px tall), which nobody reads from across a room.
 */
const ARROWS: Record<string, string> = {
  '←': 'M8.5 5h-7M4.5 2l-3 3 3 3',
  '→': 'M1.5 5h7M5.5 2l3 3-3 3',
  '↑': 'M5 8.5v-7M2 4.5l3-3 3 3',
  '↓': 'M5 1.5v7M2 5.5l3 3 3-3',
}

/** An arrow, wherever it stands in what a cap says: the shortcut sheet folds four chords into one cap, "← → ↑ ↓". */
const ARROW = /([←→↑↓])/

/**
 * What a cap shows: its words, with every arrow among them drawn. The arrow's character stays in the cap,
 * taking no room (`.k-kbd__char`), so the cap's text is what it was for whoever reads it: a screen reader, a
 * copy, a test.
 */
function shown(token: string): ReactNode {
  if (!ARROW.test(token)) return token
  return token.split(ARROW).map((piece, i) =>
    piece in ARROWS ? (
      <Fragment key={i}>
        <svg className="k-kbd__arrow" viewBox="0 0 10 10" aria-hidden="true" focusable="false">
          <path d={ARROWS[piece]} />
        </svg>
        <span className="k-kbd__char">{piece}</span>
      </Fragment>
    ) : (
      piece
    ),
  )
}

/** A key chord as key caps, in the platform's notation: ⇧ ⌘ Z on macOS, Ctrl Shift Z elsewhere. */
export function Kbd({ chord, className }: KbdProps) {
  return (
    <kbd className={cx('k-kbd', className)}>
      {chordTokens(chord).map((token, i) => (
        <kbd key={i} className="k-kbd__key">
          {shown(token)}
        </kbd>
      ))}
    </kbd>
  )
}
