import { ASKS_THE_WALK } from '../routing'

/** What `routing` gives while no connector asks the walk (`ASKS_THE_WALK` of ../routing.ts): its routes by the search alone. */
export function bySearchAlone<T>(routing: () => T): T {
  const words = [...ASKS_THE_WALK]
  ASKS_THE_WALK.clear()
  try {
    return routing()
  } finally {
    for (const word of words) ASKS_THE_WALK.add(word)
  }
}
