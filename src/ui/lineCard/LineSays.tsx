import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { lineNow } from './read'
import { takenWords } from './taken'
import './lineCard.css'

/** One line of what a connector says, where it says it; `about` is how the sheet and a test tell the lines apart. */
function Sentence({ about, words }: { about: 'is' | 'taken' | 'tags'; words: string }) {
  if (words === '') return null
  return (
    <span className="whatis__sentence" data-line={about}>
      {words}
    </span>
  )
}

/**
 * What a connector says on its card, under its name (a pointer that rests on a line is shown what the line
 * is, as it is for a shape): what it is, in the Design tab's sentence; when it is taken, what alone it takes and
 * what it carries, in the words of the signs it wears; and what only its tags say. AI factory's alone: in Basic
 * a connector is no part of a run, and this draws nothing.
 */
export function LineSays({ connector }: { connector: ID }) {
  const factory = useUI((s) => s.appMode === 'factory')
  // Drawn anew with the drawing: every sentence here is read from it.
  useDoc((s) => s.doc)
  const line = factory ? lineNow(connector) : undefined
  if (!line) return null
  return (
    <div className="line-says">
      <Sentence about="is" words={line.is} />
      <Sentence about="taken" words={takenWords(line)} />
      <Sentence about="tags" words={line.tags} />
    </div>
  )
}
