import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import type { ID } from '../../model/types'
import { countOfStages } from './noteDocShares'

/*
 * The pictures that a stage leaves bare now: an image shape whose slab waits for its share, the pictures of a
 * sticky note that wait for theirs. Whoever takes a picture of the stage asks the count after a frame, of the
 * shapes that the frame holds, to say how many pictures that frame does not draw.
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
    /** How many pictures are bare now: with `held`, those of the shapes that it holds alone. */
    count(held?: (shape: ID) => boolean): number {
      let sum = 0
      for (const { of, pictures } of said.values()) if (held === undefined || (of !== undefined && held(of))) sum += pictures
      return sum
    },
  }
}

const leftBareOn = countOfStages(leftBare)

/** How many pictures the stage leaves bare now: with `held`, of the shapes that it holds alone, as a frame holds a part of the stage. */
export const picturesLeftBare = (stage: object, held?: (shape: ID) => boolean): number => leftBareOn(stage).count(held)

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
