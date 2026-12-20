import { ASKS_THE_WALK } from '../routing'

/** What `routing` gives while every right-angled connector of two automatic ends past the gate asks the walk before the search (`ASKS_THE_WALK` of ../routing.ts). */
export function withTheWalkFirst<T>(routing: () => T): T {
  ASKS_THE_WALK.add('pastTheGate')
  try {
    return routing()
  } finally {
    ASKS_THE_WALK.delete('pastTheGate')
  }
}
