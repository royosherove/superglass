import type { ExplanationBlock } from '../../model/types'
import type { Cut } from './cut'
import { Explanation } from './Explanation'

/**
 * A person's own words as the card that says what a shape is shows them (src/ui/whatIs), and as the dialog of
 * "Add an explanation…" shows them beside its field: ONE element for both, so that the look is cut exactly
 * where the card cuts. THE CUT is `.explain-cut` (./explain.css): 18 times the words' own size at the most,
 * and what is cut fades out. `.whatis__words` is the card's sheet's: the hairline over the words, and for an
 * audience their size and how much of the stage they may take. `box` and `cut` are the caller's `useCut()`
 * (./cut.ts), which so knows whether to say that words are cut.
 *
 * WHAT CAN BE PRESSED IN A CARD'S WORDS IS PRESSED (`live`): a link says where it goes and opens a new tab, a
 * picture is shown large. This is the ONE place that says so, for the card and for the look alike;
 * the card takes the pointer by what it then draws (src/ui/whatIs/WhatIsCard.tsx), so words with
 * nothing to press still let the pointer through.
 */
export function CardWords({ blocks, box, cut }: { blocks: readonly ExplanationBlock[] } & Cut) {
  return (
    <div className="whatis__words">
      <div ref={box} className="explain-cut" data-cut={cut}>
        <Explanation blocks={blocks} live />
      </div>
    </div>
  )
}
