import { originLine, readPackFrom } from '../../extend/packs/origin'
import { insideCurlyMarks } from '../../model/line'
import { NameChip } from '../kit/NameChip'

/**
 * Where an installed pack is from, in one line: the app's word, then the repository and the folder in a chip,
 * then the commit and the day in the app's words. `said` is what the server said of the pack, unread: here it is
 * read part by part by the rules of the note of origin, and where one part fails nothing is laid. The line is
 * text: it takes no press and no keyboard, and nothing of it is an attribute.
 *
 * A chunk of its own, so the rules of an address load only once a pack carries such a word.
 */
export default function PackFromLine({ said, className }: { said: unknown; className: string }) {
  const from = readPackFrom(said)
  if (!from) return null
  const { word, chip, after } = originLine(from)
  return (
    <span className={className} data-pack-from="">
      {word} <NameChip name={insideCurlyMarks(chip)} />
      {after}
    </span>
  )
}
