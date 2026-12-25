import { useThree } from '@react-three/fiber'
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import type { Mesh } from 'three'
import type { FormName } from '../../cornerMark/forms'
import type { WornMark } from '../../cornerMark/worn'
import type { ShapeKind, Size3, Vec2 } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { stageFrame } from '../factory/frame'
import { standsUp, useLowView } from '../nodes/labelView'
import { useGraphicsEpoch } from '../stageSurface'
import { createMarkMesh } from './markMesh'
import type { MarkMesh, MarkPicture } from './markMesh'
import { seatOnStage } from './markRules'
import type { MarkSeat, MarkStands } from './markRules'
import { signCorner, signSeat } from './zoneSignRules'
import type { StageSign } from './zoneSignRules'
import type { MarkSlot } from './slots'

/**
 * The marks that the shapes of a stage wear at their corners, all of them one object of the scene
 * (./markMesh.ts). `CornerMarks` is laid round the shapes; a shape that wears a mark asks `useCornerMark` and
 * tells its mark how it stands whenever it puts itself in place. A zone that wears a picture before its title
 * lays `ZoneSign` and tells it the same.
 *
 * WHILE NO SHAPE WEARS A MARK NOTHING OF THIS IS IN THE SCENE AND NOTHING IS MADE: no object, no picture and
 * no array. The object is made when the first shape takes a slot and let go when the last gives its slot back.
 */

/** What a shape reaches of the one object. */
interface MarksDoor {
  take: () => MarkSlot
  give: (slot: MarkSlot) => void
  seat: (slot: MarkSlot, form: FormName, seat: MarkSeat) => void
  picture: (slot: MarkSlot, picture: MarkPicture, seat: MarkSeat, standing: boolean, letters: number) => void
  stand: (slot: MarkSlot, stands: MarkStands) => void
}

const Marks = createContext<MarksDoor | null>(null)

export function CornerMarks({ children }: { children: ReactNode }) {
  const made = useRef<MarkMesh | null>(null)
  const [object, setObject] = useState<Mesh | null>(null)
  const get = useThree((three) => three.get)

  const door = useMemo<MarksDoor>(
    () => ({
      take() {
        if (!made.current) {
          const marks = createMarkMesh()
          // For whoever looks at the stage from outside: the marks as its camera sees them now.
          marks.mesh.userData.seen = () => marks.seen(get().camera, stageFrame.height)
          made.current = marks
          setObject(marks.mesh)
        }
        return made.current.take()
      },
      give(slot) {
        const marks = made.current
        if (!marks) return
        marks.give(slot)
        if (marks.taken > 0) return
        marks.dispose()
        made.current = null
        setObject(null)
      },
      seat: (slot, form, seat) => made.current?.seat(slot, form, seat),
      picture: (slot, picture, seat, standing, letters) => made.current?.picture(slot, picture, seat, standing, letters),
      stand: (slot, stands) => made.current?.stand(slot, stands),
    }),
    [get],
  )

  useEffect(
    () => () => {
      made.current?.dispose()
      made.current = null
    },
    [],
  )

  // What a 2D canvas holds can be emptied with the graphics context: the picture is painted again.
  const graphics = useGraphicsEpoch()
  const paintedIn = useRef(graphics)
  useEffect(() => {
    if (paintedIn.current === graphics) return
    paintedIn.current = graphics
    made.current?.repaint()
  }, [graphics])

  return (
    <Marks.Provider value={door}>
      {children}
      {object && <primitive object={object} />}
    </Marks.Provider>
  )
}

/** Tells the mark of a shape how the shape stands at this moment. It does nothing while the shape wears no mark. */
export type TellMark = (stands: MarkStands) => void

/**
 * The mark of one shape: `mark` is what the shape wears (undefined: nothing), and the answer is called from
 * the shape's own step with where it stands, how it is turned, how far it has grown and how solid it is.
 * A shape made of artwork hands the outline of its picture (`footprint`) and how tall its relief stands (`top`).
 * Outside `CornerMarks` no mark is drawn.
 */
export function useCornerMark(mark: WornMark | undefined, kind: ShapeKind, size: Size3, footprint?: readonly Vec2[] | null, top = size.height): TellMark {
  // A mark with a form takes its place here. The picture of a zone has its own: `ZoneSign`.
  const state = mark?.form === undefined ? undefined : mark
  const { door, slot } = usePlace(state !== undefined)

  const form = state?.form
  const corner = state?.corner
  const { width, depth, height } = size
  useLayoutEffect(() => {
    if (door && slot.current && form && corner) door.seat(slot.current, form, seatOnStage(corner, kind, { width, depth, height }, footprint ? { footprint, top } : null))
  }, [door, slot, form, corner, kind, width, depth, height, footprint, top])

  return useTell(door, slot)
}

/** A place among the marks for as long as something is worn, and the door to the one object. */
function usePlace(worn: boolean): { door: MarksDoor | null; slot: RefObject<MarkSlot | null> } {
  const door = useContext(Marks)
  const slot = useRef<MarkSlot | null>(null)
  useLayoutEffect(() => {
    if (!door || !worn) return
    const taken = door.take()
    slot.current = taken
    return () => {
      slot.current = null
      door.give(taken)
    }
  }, [door, worn])
  return { door, slot }
}

/** What a shape calls to say how it stands: it reaches the place the shape has now, and does nothing while it has none. */
function useTell(door: MarksDoor | null, slot: RefObject<MarkSlot | null>): TellMark {
  return useCallback(
    (stands) => {
      if (door && slot.current) door.stand(slot.current, stands)
    },
    [door, slot],
  )
}

interface ZoneSignProps {
  sign: StageSign
  /** The zone as it stands on the stage: the picture lies level in its north-west corner, as its title does. */
  size: Size3
  /** The 3D view, and whether the names of the diagram face the camera there: the picture stands up where the title does. */
  in3d: boolean
  billboard: boolean
  /** Handed what the zone calls to say how it stands, for as long as the picture is worn, and null when it is worn no longer. */
  onTell: (tell: TellMark | null) => void
}

/**
 * The picture that a zone wears before its title: one of the marks of the stage, in its own colours. It lays
 * nothing in the scene itself. Outside `CornerMarks` no picture is drawn.
 *
 * Where it stands up and the readable names of this browser are on, it is told the letters of its title: a
 * title that is seen small is read from its readable name, and the picture hangs on the row of that name.
 */
export function ZoneSign({ sign, size, in3d, billboard, onTell }: ZoneSignProps) {
  const { door, slot } = usePlace(true)
  const standing = standsUp(useLowView(), in3d, billboard)
  const named = useUI((s) => s.names)
  const { artwork, art, side, corner } = sign
  const letters = named ? sign.letters : 0
  const { width, depth, height } = size
  useLayoutEffect(() => {
    const stands = { width, depth, height }
    if (door && slot.current) door.picture(slot.current, { artwork, art }, signSeat(stands, side, signCorner(stands, corner), sign.letters), standing, letters)
  }, [door, slot, artwork, art, side, corner, sign.letters, letters, width, depth, height, standing])

  const told = useTell(door, slot)
  useLayoutEffect(() => {
    onTell(told)
    return () => onTell(null)
  }, [onTell, told])
  return null
}
