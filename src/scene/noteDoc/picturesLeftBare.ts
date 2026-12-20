import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import type { ID } from '../../model/types'
import { countOfStages } from './noteDocShares'

/*
 * The pictures that a stage leaves bare now: an image shape whose slab waits for its share, the pictures of a
 * sticky note that wait for theirs. Whoever takes a picture of the stage asks the count after a frame, to say
 * how many pictures that frame does not hold.
 */

/** The count of one stage: who leaves how many pictures bare, each with the shape that it belongs to. */
export function leftBare() {
  const said = new Map<object, { of: ID | undefined; pictures: number }>()
  return {
    /** `who` leaves `pictures` bare on the shape `of`, until it says otherwise; none is said as 0. */
    say(who: object, of: ID | undefined, pictures: number): void {
      if (pictures > 0) said.set(who, { of, pictures })
      else said.delete(who)
    },
    /** How many pictures are bare now: with `only`, those of these shapes alone. */
    count(only?: readonly ID[]): number {
      let sum = 0
      for (const { of, pictures } of said.values()) if (only === undefined || (of !== undefined && only.includes(of))) sum += pictures
      return sum
    },
  }
}

const leftBareOn = countOfStages(leftBare)

/** How many pictures the stage leaves bare now: with `only`, of these shapes alone. */
export const picturesLeftBare = (stage: object, only?: readonly ID[]): number => leftBareOn(stage).count(only)

/** Says to the stage, for as long as it holds, that the shape `of` leaves `pictures` bare. */
export function useLeavesBare(of: ID | undefined, pictures: number): void {
  const stage = useThree((state) => state.scene)
  useEffect(() => {
    if (pictures <= 0) return
    const who = {}
    const count = leftBareOn(stage)
    count.say(who, of, pictures)
    return () => count.say(who, of, 0)
  }, [stage, of, pictures])
}
