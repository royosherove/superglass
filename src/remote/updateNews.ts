/**
 * The event `update` of whichever stream this tab has open, on its way to the card of a newer version: a stream
 * hands on what it heard, and whoever listens reads it. Nobody listens until the card was loaded.
 */
let listener: ((data: string) => void) | null = null

export function hearUpdate(heard: (data: string) => void): () => void {
  listener = heard
  return () => {
    if (listener === heard) listener = null
  }
}

export const updateNewsCame = (data: string): void => listener?.(data)
