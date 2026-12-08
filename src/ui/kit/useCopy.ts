import { useEffect, useState } from 'react'
import type { RefObject } from 'react'

/** How long a copy says that it was made. */
const SAID_FOR_MS = 2000

export type Copied = 'no' | 'yes' | 'failed'

/** What a button that copies says in the place of its name, for two seconds after a press. */
export const COPIED = 'Copied'
export const NOT_COPIED = {
  /** The text is drawn beside the button: it has been selected for the person. */
  selected: 'Not copied: the text is selected, copy it with the keys of your browser',
  /** Nothing is drawn that could be selected. */
  refused: 'Not copied: the browser did not allow it',
} as const

/** Whether the clipboard took the text. A page read over plain http from another computer has no clipboard at all. */
function written(text: string): Promise<boolean> {
  try {
    return navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    )
  } catch {
    return Promise.resolve(false)
  }
}

/**
 * The press that copies a text, the one place for it: `copy` hands the text to the clipboard, and where the
 * clipboard does not take it (a browser that refuses, a page that is not looked at, a page with no clipboard)
 * the element that draws the text, `shown`, is selected, so that the keys of the browser copy it. `says` is what
 * the button says in the place of its own name for two seconds after: how it went, or null.
 */
export function useCopy(text: string, shown?: RefObject<HTMLElement | null>): { copied: Copied; says: string | null; copy: () => Promise<void> } {
  const [copied, setCopied] = useState<Copied>('no')
  useEffect(() => {
    if (copied === 'no') return
    const timer = window.setTimeout(() => setCopied('no'), SAID_FOR_MS)
    return () => window.clearTimeout(timer)
  }, [copied])
  const copy = async (): Promise<void> => {
    const took = await written(text)
    if (!took && shown?.current) window.getSelection()?.selectAllChildren(shown.current)
    setCopied(took ? 'yes' : 'failed')
  }
  const says = copied === 'yes' ? COPIED : copied === 'failed' ? NOT_COPIED[shown === undefined ? 'refused' : 'selected'] : null
  return { copied, says, copy }
}
