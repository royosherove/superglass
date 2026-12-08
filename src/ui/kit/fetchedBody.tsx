import { lazy, useState } from 'react'
import type { ComponentType } from 'react'

export interface FetchedBody<P> {
  /** The body: drawn at once where its chunk has come, and when it comes where it has not (inside the kit's `TypingAhead`, which keeps the keys typed meanwhile). */
  Body: ComponentType<P>
  /** Asks for the chunk ahead of the first opening: when the door to the dialog comes on the screen. */
  fetchBody: () => void
}

/**
 * The body of a dialog as a chunk of its own, which is not in the app's first download: `load` is its `import()`.
 * A chunk that has come is drawn at once, with the keyboard in its field. (React's `lazy` alone would first show
 * what stands in for it, for a third of a second, however long the chunk has been here.)
 */
export function fetchedBody<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): FetchedBody<P> {
  let here: ComponentType<P> | undefined
  const fetched = () =>
    load().then((chunk) => {
      here = chunk.default
      return chunk
    })
  const Lazy = lazy(fetched)
  function Body(props: P) {
    // Chosen once for an opening: the same component draws it from its first drawing to its last.
    const [Chosen] = useState<ComponentType<P>>(() => here ?? Lazy)
    return <Chosen {...props} />
  }
  return { Body, fetchBody: () => void fetched() }
}
