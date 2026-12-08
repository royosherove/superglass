import { Fragment } from 'react'
import { MARK } from './marks'

/**
 * A sentence of the reader's with a name of the trace or of its file in it, as a person reads it: the name is
 * React text in a `<bdi>`, so that a name written right to left does not turn the sentence around it. Ask the
 * sentence with `SAID` (./marks).
 */
export function Said({ text }: { text: string }) {
  const parts = text.split(MARK)
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <bdi key={index} className="traces-name traces-name--inline">
            {part}
          </bdi>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  )
}
