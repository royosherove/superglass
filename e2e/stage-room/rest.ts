import type { Page } from '@playwright/test'
import type { Box, Stood } from '../../src/stageRoom/tries/room.ts'
import type { WithReader } from './read.ts'

/*
 * AT REST, READ FOR SECONDS (a cure was read once and the bar chased its pin): every
 * box of the room in EVERY FRAME, by the one reader.
 */

/** Rule 7 reads the room for so long. */
export const REST_MS = 2000

/**
 * Reads every thing's box in every frame for so long. A thing is told from its like by its id and its turn
 * among those of that id; `timesMoved` counts the frames in which it stood more than `slack` px from where it
 * stood the frame before, `furthest` is the most px it ever stood from its first place.
 */
export const readFor = (page: Page, ms: number, slack: number): Promise<Stood> =>
  page.evaluate(
    ([ms, slack]) =>
      new Promise<Stood>((resolve) => {
        const seen = new Map<string, Stood['things'][number] & { first: Box; last: Box }>()
        const apart = (a: Box, b: Box): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.x + a.width - b.x - b.width), Math.abs(a.y + a.height - b.y - b.height))
        const began = performance.now()
        let frames = 0
        const look = () => {
          frames += 1
          const turn = new Map<string, number>()
          for (const thing of (window as WithReader).__roomTries!.read().things) {
            const nth = turn.get(thing.id) ?? 0
            turn.set(thing.id, nth + 1)
            const key = `${thing.id}#${nth}`
            const was = seen.get(key)
            if (!was) {
              seen.set(key, { id: thing.id, name: thing.name, of: thing.of, moves: thing.moves, first: thing.box, last: thing.box, framesSeen: 1, timesMoved: 0, furthest: 0 })
              continue
            }
            was.framesSeen += 1
            if (apart(thing.box, was.last) > slack) was.timesMoved += 1
            was.furthest = Math.max(was.furthest, apart(thing.box, was.first))
            was.last = thing.box
          }
          if (performance.now() - began < ms) requestAnimationFrame(look)
          else resolve({ frames, things: [...seen.values()].map(({ first: _first, last: _last, ...stood }) => stood) })
        }
        requestAnimationFrame(look)
      }),
    [ms, slack] as const,
  )
