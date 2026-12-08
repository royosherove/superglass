import { useEffect, useState } from 'react'
import type { MakeWhat } from '../../patterns/types'
import { tell } from './said'
import type { Told } from './said'

/** How long the keys rest before a new drawing is asked for, in milliseconds: a number typed digit by digit is one answer. */
export const REST_MS = 150

export interface Said extends Told {
  /** True while the rows hold other answers than `made` shows: a new drawing is on its way, or the answers are refused. */
  behind: boolean
}

/**
 * What is told of the answers in the rows, a rest of the keys after they change. The last answers always win:
 * a change during the rest starts it again. `what` must be the same object for the same answers.
 */
export function useSaid(what: MakeWhat): Said {
  const [told, setTold] = useState<Told>(() => tell(null, what))
  useEffect(() => {
    if (told.of === what) return
    const timer = window.setTimeout(() => setTold((was) => tell(was, what)), REST_MS)
    return () => window.clearTimeout(timer)
  }, [what, told.of])
  return { ...told, behind: told.of !== what || told.refused !== null }
}
