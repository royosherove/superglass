import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'

/**
 * A small root of its own at the end of the page, made with its first use and kept: where what belongs to no
 * part of the app's own tree is shown (the sheet of a set, the plate that offers a repaint). `mark` names its
 * element (`data-<mark>`) for whoever looks at the page.
 */
export function ownRoot(mark: string): () => Root {
  let root: Root | null = null
  return () => {
    if (!root) {
      const element = document.createElement('div')
      element.setAttribute(`data-${mark}`, '')
      document.body.appendChild(element)
      root = createRoot(element)
    }
    return root
  }
}
