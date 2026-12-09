import { Suspense, useDeferredValue, useLayoutEffect } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { fontIsRead, noteFontRead } from '../fonts'
import { WordsToCome } from './WordsToCome'

interface WordsWhenReadProps {
  /** The font's file that the words are drawn with; null for words that are painted with the system's fonts. */
  font: string | null
  /**
   * The words are tried in the first pass as well: that asks the text renderer for the font's file at once and
   * not a pass later. For the few texts of a drawing (a layer's tab, a connector's text), not for every name.
   */
  asksAtOnce?: boolean
  children: ReactNode
}

/** Never comes: what is tried beside it, behind the same boundary, is not put on the stage. */
function Never(): never {
  throw new Promise<never>(() => {})
}

/** These words are on the stage, so their font's file is read: the next text in it has nothing to wait for. */
function OnStage({ font, children }: Pick<WordsWhenReadProps, 'font' | 'children'>): ReactNode {
  useLayoutEffect(() => {
    if (font !== null) noteFontRead(font)
  }, [font])
  return children
}

/**
 * Words that the text renderer draws, with whatever comes on the stage together with them. The first text of a
 * font's file waits until the file is read, and React puts what replaces a shown fallback on the stage no sooner
 * than 300 ms after the fallback came. So such words do not start behind the fallback: the place-holder is the
 * boundary's content first, and the words come in a later pass of their own, which React holds back only until
 * the file is read. Nothing else on the stage waits for them; a picture of the stage does, by the place-holder.
 */
export function WordsWhenRead({ font, asksAtOnce = false, children }: WordsWhenReadProps): ReactElement {
  const words = useDeferredValue(true, font === null || fontIsRead(font) ? undefined : false)
  return (
    <Suspense fallback={<WordsToCome />}>
      {words ? (
        <OnStage font={font}>{children}</OnStage>
      ) : (
        <>
          <WordsToCome />
          {asksAtOnce && (
            <Suspense fallback={null}>
              {children}
              <Never />
            </Suspense>
          )}
        </>
      )}
    </Suspense>
  )
}
