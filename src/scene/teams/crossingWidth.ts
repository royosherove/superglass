import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import type { LensReading } from '../../factory/lenses'
import { playbackInternals } from '../../factory/playback'
import type { ID } from '../../model/types'

/**
 * While the lens "Teams" is on, a connector between two teams is drawn wider than the lines beside it, and at
 * least 2 px wide on the screen at every zoom (at the zoom a large drawing opens at,
 * every line is at its least width, and a crossing could not be told from any other connector).
 */
export const CROSSING = {
  /** The least width of a crossing on the screen, in pixels. */
  leastPx: 2,
  /** How many times the width of the same line with no lens. */
  times: 1.75,
} as const

/** The lens and its group that hold the connectors between two teams (src/factory/teams/lens.ts). */
const TEAMS_LENS = 'teams'
const BETWEEN_GROUP = 'between'

const crossings = new WeakMap<LensReading, ReadonlySet<ID>>()
const NONE: ReadonlySet<ID> = new Set()

/** The connectors between two teams of a lens's reading: those of the group "Between teams" of the lens Teams, none under any other lens. */
export function crossingsOf(reading: LensReading | null): ReadonlySet<ID> {
  if (reading === null || reading.lens !== TEAMS_LENS) return NONE
  let known = crossings.get(reading)
  if (!known) crossings.set(reading, (known = new Set(reading.groups.find((group) => group.id === BETWEEN_GROUP)?.edges ?? [])))
  return known
}

export interface LineWidth {
  /** The width of the line in world units. */
  drawnWidth: number
  /** The least it is drawn at, in pixels of the screen. */
  least: number
}

/** A line's width as it is, or as a crossing wears it: wider by `CROSSING.times`, and never under `CROSSING.leastPx` on the screen. */
export function crossingWidth(width: LineWidth, crossing: boolean): LineWidth {
  return crossing ? { drawnWidth: width.drawnWidth * CROSSING.times, least: Math.max(width.least * CROSSING.times, CROSSING.leastPx) } : width
}

/**
 * The width a connector is drawn at: its own, or a crossing's while the lens on the stage says it goes from one
 * team to another. The lens on the stage is read every frame, as the connector's colour is; a change asks for
 * one frame more, on which the line has its new width.
 */
export function useCrossingWidth(id: ID, width: LineWidth): LineWidth {
  const [crossing, setCrossing] = useState(false)
  const invalidate = useThree((state) => state.invalidate)
  useFrame(() => {
    const now = crossingsOf(playbackInternals.lens().reading).has(id)
    if (now !== crossing) setCrossing(now)
  })
  useEffect(() => invalidate(), [crossing, invalidate])
  return crossingWidth(width, crossing)
}
