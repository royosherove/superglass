import { useThree } from '@react-three/fiber'
import { memo, useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import type { Group } from 'three'
import type { Relief } from '../../art/relief'
import { footprintOutline } from '../../geometry/outline'
import { INK_DARK, INK_LIGHT, mix } from '../../model/colors'
import type { CornerHanded } from '../../model/radiusWord'
import type { Color, ShapeKind, Size3, Vec2 } from '../../model/types'
import type { WorkingLook } from '../../runDebug/working'
import { workingBeat } from '../../sim/pulse'
import { useUI } from '../../store/uiStore'
import { stageFrame } from '../factory/frame'
import { artOutlines, outlinesKnown } from './artOutline'
import { ORDER, RING_DEEPEN, RING_LIFT, RING_ORDER, WORK_RING_ORDER } from './constants'
import { usePresencePaint } from './presence'
import {
  createRing,
  disposeRing,
  LENS_BAND,
  LIT_RING_NAME,
  litBand,
  paintRingBand,
  paintRingColor,
  paintRingInk,
  paintRingStrength,
  paintRingWash,
  reshapeRing,
  ringRound,
  WORK_RING_COLOR,
  WORK_RING_NAME,
  workBand,
  workStrength,
  workWash,
} from './ring'
import type { RingBand, RingMesh } from './ring'
import { traceAhead } from './traceAhead'

/**
 * Gives a shape its ring: a colour, or null for none; how strong it is of what its shape is drawn with, 0 to 1
 * (1 when not said); for a ring whose place changes from frame to frame, where its two edges run now; and, for
 * a ring of work, how strong the shape's own ground is washed where the names leave too little of the ring
 * (onShape.ts).
 */
export type RingGiver = (color: Color | null, strength?: number, band?: RingBand, wash?: number) => void

/**
 * Gives a shape the ring it wears while it is at work, or takes it away: its look, and which other rings the
 * shape wears in this frame, a lens's and the lit one: they decide where this one runs (`workBand`).
 */
export type WorkGiver = (look: WorkingLook | undefined, lens: boolean, lit: boolean) => void

/** Where a ring runs: where it is told to in this frame, else the lit ring's share of the stage, else the place of a lens's ring. */
function placeOf(band: RingBand | undefined, lit: boolean): RingBand {
  return band ?? (lit ? litBand(stageFrame.width) : LENS_BAND)
}

export interface NodeRingProps {
  /** The shape's group. The ring is put into it and taken out of it as the tint comes and goes. */
  parent: RefObject<Group | null>
  kind: ShapeKind
  size: Size3
  /** The corners that the shape's style answers (`cornerHanded`): a radius, or cut straight. Absent: the corners of its kind. */
  radius?: CornerHanded
  /**
   * The shape's own outline (`nodeFootprint`), for a shape whose kind alone does not give it: one made of
   * artwork. The ring goes round the footprint as a whole, not round each part of the picture.
   */
  footprint?: readonly Vec2[] | null
  /**
   * The relief of a shape made of artwork. The marks of the selection go round what the picture paints, part by
   * part (NodeHighlight), and paint may poke out of the footprint: the ring goes round the footprint and those
   * parts together, so that it is outside the selection outline wherever that runs.
   */
  relief?: Relief | null
  /** 1, or less on a layer that is out of focus: the ring is as faint as its shape. */
  opacity: number
  /**
   * The shape is selected: its ring is drawn after the glow that lies round it, so that the glow does not
   * colour it and both lines are seen as they are.
   */
  front: boolean
  /** The diagram's background is light: the ring is drawn in its colour deepened towards ink (`RING_DEEPEN`). */
  light: boolean
  /** How tall the shape stands (`nodeStandingHeight`), where that is not its size's height: its own ground, which a ring of work may wash, is the top of it. */
  top?: number
  /**
   * This is the ring round a shape that is lit while someone presents ("Spotlight", 2.8), not a lens's. It runs
   * outside the place of a lens's ring, as wide as the stage asks (`litBand`). Its colour is drawn as it is
   * given, on a light diagram too: it answers for the canvas already. And it is as strong as its shape is THERE
   * (the shape's presence, not its emphasis) times the strength it is given.
   */
  lit?: boolean
  /**
   * This is the ring round a shape that is working on something (`WorkRing`), not a lens's. Like the lit ring it
   * is as strong as its shape is THERE, so a shape that has stepped back for what is lit still shows that it
   * works; unlike it, its colour is deepened on a light diagram, and its band is handed to it with every beat.
   * It is drawn after the work of a run (`WORK_RING_ORDER`) and wears a hairline of the canvas's ink on both its
   * edges, so that a pile of work on the shape does not hide it and green tiles beside it are told from it. Where
   * the names leave too little of it, the shape's own ground is washed in its colour (onShape.ts).
   */
  work?: boolean
  /** Filled in with the function that gives the shape its ring. */
  tint: RefObject<RingGiver | null>
}

/**
 * The ring of a lens round a shape (docs/design/ai-factory-spec.md 2.7, 6.2), in the colour the stage gives
 * the shape (`stationLook(id).tint`): its group in the lens.
 *
 * The shape reads its tint where it reads how far forward it stands, in its frame callback, and hands it to
 * the function this piece fills in. While the tint stays as it is nothing happens here. When it changes the
 * ring is made, painted in another colour or taken away at once, in that frame, with no render of the shape
 * or of this piece: with no tint there is nothing in the scene for it, no object and no draw call.
 *
 * The ring is part of the picture (see ring.ts): it is drawn in a capture and while presenting, on a shape
 * nobody points at, and it is as strong as its shape is drawn. It is painted with the shape's presence times
 * its emphasis, so it fades with its layer, arrives and leaves with the shape and steps back with it.
 *
 * Round a picture it follows the footprint and what the picture paints, which has to be traced, a few
 * milliseconds a picture. No frame waits for that (traceAhead.ts): pictures are traced ahead in idle moments; a
 * ring whose picture is not traced yet goes round the footprint at once, and round the paint in the first
 * frame after the picture is traced. Only a capture traces there and then.
 */
export const NodeRing = memo(function NodeRing({ parent, kind, size, radius, footprint, relief, opacity, front, light, top, lit = false, work = false, tint }: NodeRingProps) {
  const { width, depth } = size
  /** Where the ground of a shape at work lies, just above the top of it, as the outline of a selected shape is traced round its top; null for a ring that washes none. */
  const ground = work ? Math.max(top ?? size.height, 1) + RING_LIFT : null
  const invalidate = useThree((s) => s.invalidate)
  const ring = useRef<RingMesh | null>(null)
  /** The tint the ring was last made or painted for; null while there is none. */
  const given = useRef<Color | null>(null)
  /** What the shape is drawn with right now: its presence times its emphasis; for a lit ring and the ring of a shape at work its presence alone. */
  const shown = useRef(1)
  /** How strong the ring was last asked to be, of that. */
  const share = useRef(1)
  usePresencePaint((strength, marks) => {
    shown.current = lit || work ? marks : strength
    if (ring.current) paintRingStrength(ring.current, shown.current * share.current * opacity)
  })

  const order = front ? ORDER.glow + 1 : work ? WORK_RING_ORDER : RING_ORDER
  useLayoutEffect(() => {
    if (ring.current) ring.current.renderOrder = order
  }, [order])

  /** The colour a ring of this group is drawn in on this diagram: the group's own, deepened on a light ground. */
  const drawn = useCallback((color: Color): Color => (light && !lit ? mix(color, INK_DARK, RING_DEEPEN) : color), [light, lit])
  /** The hairline the ring of a shape at work wears: the ink that is read on this diagram's canvas. */
  const hairline = work ? (light ? INK_DARK : INK_LIGHT) : null
  // The diagram's background changed under a ring that is on.
  useLayoutEffect(() => {
    if (ring.current && given.current) paintRingColor(ring.current, drawn(given.current))
    if (ring.current && hairline) paintRingInk(ring.current, hairline)
  }, [drawn, hairline])

  // A lens rings every shape of a diagram at the press of a key, and tracing what a picture paints takes
  // milliseconds a picture: too long for that one frame (5.5 of the specification). In the AI factory interface,
  // where a ring can come, the picture is traced ahead in an idle moment, so that its ring finds it traced.
  const ahead = useUI((s) => s.appMode === 'factory')
  useEffect(() => {
    if (ahead && relief) traceAhead(relief)
  }, [ahead, relief])

  /**
   * True while the ring goes round the footprint alone because its picture is not traced yet (a lens turned on
   * before the page had an idle moment). It is put round what the picture paints in the first frame after that
   * is traced, whoever traced it.
   */
  const rough = useRef(false)
  // Worked out when a ring is made, not before: a shape with no ring asks for none of it.
  const outline = useCallback((): readonly Vec2[] => {
    rough.current = false
    if (!footprint) return footprintOutline(kind, width, depth, radius)
    if (!relief) return footprint
    let parts = outlinesKnown(relief)
    if (!parts) {
      // A capture is the picture as it is to be, from its first frame, whatever that takes.
      if (useUI.getState().exporting) parts = artOutlines(relief)
      else {
        rough.current = true
        traceAhead(relief, invalidate)
        return footprint
      }
    }
    const round = parts.length > 0 ? ringRound([footprint, ...parts]) : []
    return round.length >= 3 ? round : footprint
  }, [footprint, relief, kind, width, depth, radius, invalidate])
  const remove = useCallback(() => {
    if (ring.current) disposeRing(ring.current)
    ring.current = null
    given.current = null
    rough.current = false
  }, [])

  // The shape was resized or became another shape: a ring that is on goes round what it is now.
  useLayoutEffect(() => {
    if (ring.current && !reshapeRing(ring.current, outline(), ground)) remove()
  }, [outline, ground, remove])

  useLayoutEffect(() => {
    tint.current = (color, strength = 1, band, wash) => {
      if (strength !== share.current) {
        share.current = strength
        if (ring.current) paintRingStrength(ring.current, shown.current * strength * opacity)
      }
      // A lit ring keeps its share of the stage's width, whatever the stage has become since it was made; a ring
      // that is handed its band runs where that says in this frame.
      if (ring.current && (lit || band)) paintRingBand(ring.current, placeOf(band, lit))
      if (ring.current && wash !== undefined) paintRingWash(ring.current, wash)
      if (color === given.current) {
        // Round the footprint alone so far: round what the picture paints as soon as that is known, and at
        // once for a capture.
        if (rough.current && relief && (outlinesKnown(relief) || useUI.getState().exporting) && ring.current && !reshapeRing(ring.current, outline(), ground)) remove()
        return
      }
      if (!color) remove()
      else if (ring.current) paintRingColor(ring.current, drawn(color))
      else {
        // An outline that is no outline has no ring: asked again on the next frame, which costs a look.
        const made = parent.current ? createRing(outline(), drawn(color), shown.current * share.current * opacity, placeOf(band, lit), hairline, ground) : null
        if (!made) return
        if (lit) made.name = LIT_RING_NAME
        else if (work) made.name = WORK_RING_NAME
        made.renderOrder = order
        parent.current?.add(made)
        ring.current = made
      }
      given.current = color
      // Whoever changed the tint is drawing this frame; one more makes sure the change is seen whenever it came.
      invalidate()
    }
    return () => {
      tint.current = null
    }
  }, [parent, relief, outline, drawn, hairline, opacity, order, lit, work, ground, tint, remove, invalidate])

  // The ring is not React's to take away: it goes when the shape goes.
  useEffect(() => remove, [remove])
  return null
})

/**
 * The ring round a shape that is working on something. While a dot of work is inside a shape, the shape
 * pulsates, and is easy to see even in a large diagram seen from far out: a third ring of
 * the shape, beside the lens's and the lit one, in one colour for every shape. It is there only while the shape
 * wears it: the ring's mesh and under it the mesh of the shape's own ground, which draws only where that ground
 * is washed (ring.ts), and nothing for a shape that does not work.
 *
 * The shape reads its look where it reads its other rings, in its frame callback, and hands it over here
 * (`WorkGiver`). A ring that beats goes by the stage's one beat (`workingBeat`): its band and its strength are
 * two numbers handed to the graphics card, nothing is made in a frame. At rest the stage draws nothing by
 * itself, so while that beat still plays (it is under 1) the ring asks for its own next frame; when the beats
 * are over it asks for none and the stage sleeps.
 */
export const WorkRing = memo(function WorkRing({ wear, ...ringed }: Omit<NodeRingProps, 'tint' | 'lit' | 'work'> & { wear: RefObject<WorkGiver | null> }) {
  const invalidate = useThree((s) => s.invalidate)
  const tint = useRef<RingGiver | null>(null)
  useLayoutEffect(() => {
    wear.current = (look, lens, lit) => {
      if (!look) {
        tint.current?.(null)
        return
      }
      const beat = look.beats ? workingBeat() : 0
      tint.current?.(WORK_RING_COLOR, look.strength * workStrength(beat), workBand(stageFrame.width, lens, lit, look.own, beat), workWash(beat))
      if (look.beats && beat < 1) invalidate()
    }
    return () => {
      wear.current = null
    }
  }, [wear, invalidate])
  return <NodeRing {...ringed} work tint={tint} />
})
