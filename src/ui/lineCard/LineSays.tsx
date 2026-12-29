import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { useDrawnForConnector } from '../neighbours/drawnFor'
import { lineNow, meansWords } from './read'
import { takenWords } from './taken'
import './lineCard.css'

/** One line of what a connector says, where it says it; `about` is how the sheet and a test tell the lines apart. */
function Sentence({ about, words }: { about: 'means' | 'is' | 'taken' | 'tags'; words: string }) {
  if (words === '') return null
  return (
    <span className="whatis__sentence" data-line={about}>
      {words}
    </span>
  )
}

/**
 * What a connector says on its card, under its name (a pointer that rests on a line is shown what the line
 * is, as it is for a shape): first what it means of its two shapes, where it says so; then, in AI factory alone,
 * what it is, in the Design tab's sentence; when it is taken, what alone it takes and what it carries, in the
 * words of the signs it wears; and what only its tags say. In Basic a connector is no part of a run: there it
 * draws what the connector means and no more, and nothing where it means nothing.
 */
export function LineSays({ connector }: { connector: ID }) {
  const factory = useUI((s) => s.appMode === 'factory')
  // Drawn anew with the drawing and with what the stage draws of its two shapes: every sentence here is read from it.
  const means = meansWords(useDrawnForConnector(connector), connector)
  const line = factory ? lineNow(connector) : undefined
  if (!line && means === '') return null
  return (
    <div className="line-says">
      <Sentence about="means" words={means} />
      {line && (
        <>
          <Sentence about="is" words={line.is} />
          <Sentence about="taken" words={takenWords(line)} />
          <Sentence about="tags" words={line.tags} />
        </>
      )}
    </div>
  )
}
