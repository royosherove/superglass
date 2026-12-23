import type { ReactNode } from 'react'
import { addressAgain, originLine, readPackFrom } from '../../extend/packs/origin'
import { insideCurlyMarks } from '../../model/line'
import { NameChip } from '../kit/NameChip'

/**
 * Where an installed pack is from, in one line: the app's word, then the repository and the folder in a chip,
 * then the commit and the day in the app's words. `said` is what the server said of the pack, unread: here it is
 * read part by part by the rules of the note of origin, and where one part fails nothing is laid. The line is
 * text: it takes no press and no keyboard, and nothing of it is an attribute.
 *
 * `afterLine` is what a caller lays after the line, beside it: it is handed the address to write again for the
 * pack, made of the parts that passed, and is not asked where no such address reads back as the same.
 *
 * A chunk of its own, so the rules of an address load only once a pack carries such a word.
 */
export default function PackFromLine({ said, className, afterLine }: { said: unknown; className: string; afterLine?: (address: string) => ReactNode }) {
  const from = readPackFrom(said)
  if (!from) return null
  const { word, chip, after } = originLine(from)
  const address = afterLine ? addressAgain(from) : null
  return (
    <>
      <span className={className} data-pack-from="">
        {word} <NameChip name={insideCurlyMarks(chip)} />
        {after}
      </span>
      {address !== null && afterLine?.(address)}
    </>
  )
}
