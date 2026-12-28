import { useDoc } from './docStore'

/**
 * Runs several changes to the document as one undo step, and gives back what they give. Inside a gesture that is
 * open already they are part of it, and whoever opened it closes it.
 *
 * What was written before the work throws stays, as one step. `transact` (src/commands/context.ts) is the one that
 * takes the step back then.
 */
export function inOneStep<T>(change: () => T): T {
  const store = useDoc.getState()
  if (store.inGesture()) return change()
  store.begin()
  try {
    return change()
  } finally {
    store.commit()
  }
}
