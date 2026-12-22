import type { Object3D } from 'three'
import { HALOS_MOST } from '../../look/glow'
import { mix } from '../../model/colors'
import type { Color } from '../../model/types'

/** Numbers shared by the pieces a shape is drawn from. World units unless a name says otherwise. */

/** Opacity of shapes on a layer that is out of focus (other layers are in focus, theirs is not). */
export const DIMMED_OPACITY = 0.22

/** Border width of a hovered shape: at least this, so shapes without a border still show one. */
export const HOVER_STROKE = 1.5
/** A selected shape's border is this much wider than usual, and never thinner than `SELECTED_MIN_STROKE`. */
export const SELECTED_EXTRA_STROKE = 1.5
export const SELECTED_MIN_STROKE = 3

/** The outline drawn over a hovered / selected shape keeps this width in screen pixels at any zoom. */
export const HOVER_LINE_PX = 1.5
export const SELECTED_LINE_PX = 2.5

/**
 * The ring of a lens round a shape (the AI factory interface: `stationLook(id).tint`) keeps this width in
 * pixels of the stage at any zoom, and stays this far clear of the selection outline, which runs on the
 * footprint: a ringed shape that is selected shows both lines, with the sheet between them.
 */
export const RING_LINE_PX = 3
export const RING_GAP_PX = 2
/** The ring lies just above the plane its shape stands on, where the glow of a selected shape lies. */
export const RING_LIFT = 0.3
/**
 * A ring is part of the picture, not a mark of the editor: it is drawn after the see-through parts of the
 * diagram it lies on (a zone, a faded connector) and before the work of a run and everything printed at a shape.
 */
export const RING_ORDER = 20
/**
 * On a light diagram the ring is drawn in its group's colour deepened this far towards ink, as a tag's tone is
 * on a connector (`DEEPEN` in scene/factory/ConnectorTags.tsx, the same number): the pale blue of "Memory and
 * context" can hardly be seen on a light sheet. The colour of the group itself does not change.
 */
export const RING_DEEPEN = 0.42
/**
 * The ring round a shape that is lit while someone presents ("Spotlight", docs/design/ai-factory-spec.md 2.8) is
 * this wide in pixels of the stage on a stage `ROOM_RING_STAGE_PX` wide and in proportion on any other (a room
 * sees a share of the picture, whatever the projector), never thinner than `ROOM_RING_LEAST_PX`. Pictures of
 * 1920 x 1080 seen at 700 px wide decided it (24 November): 6 px is told at once on a dark canvas, on a light
 * one among blue shapes it takes 8, and 10 begins to cover the names.
 */
export const ROOM_RING_PX = 8
export const ROOM_RING_STAGE_PX = 1920
export const ROOM_RING_LEAST_PX = 4
/**
 * The name of a lit shape begins this far outside that ring, in pixels of the stage: no letter of the one name a
 * room must read lies under the ring (`litNameClear` in ring.ts).
 */
export const ROOM_NAME_AIR_PX = 2
/**
 * The ring round a shape that is working on something (it pulsates, so that even in a large diagram seen
 * from far out it is easy to see which shape is working) beats between these two widths,
 * in pixels of the stage at any zoom: the first at the foot of a beat, the second at its top. Round the shape
 * that works on the piece of work in hand it is the wider pair. At its top a ring that begins at the shape ends
 * 7.75 px out: on the largest example at 15 per cent the nearest neighbour of a shape at work stands 15.6 px
 * away, so the rings of two neighbours seldom meet; where they do they are drawn as they are, one over the other.
 */
export const WORK_RING_PX = { foot: 3, top: 4.5 } as const
export const OWN_WORK_RING_PX = { foot: 4, top: 7 } as const
/**
 * How strong that ring is drawn at the foot of a beat, of what it is at the top. A picture of the largest
 * example at 15 per cent decided it (25 November): at 0.55 a ring at its foot is a dim line on a dark canvas
 * that a room does not find; at three quarters it is told, and the beat still shows, by its width most of all.
 */
export const WORK_RING_FOOT = 0.75
/**
 * That ring is drawn after the work of a run and before everything printed at a shape (a connector's tags, a
 * shape's numbers, the sign of a wait): a pile of work that stands on a working shape hid its ring where it was
 * drawn with the other rings (`RING_ORDER`), and the rule is that a room sees which shape works.
 */
export const WORK_RING_ORDER = 51
/**
 * The ground of a shape at work, washed where the names leave too little of its ring (onShape.ts), is drawn under
 * every name's letters (no name is made unreadable for a mark): after the signs on the
 * lines (44) and before the first readable name (45, `NAME_ORDER` of scene/names/nameRules.ts), so before the work
 * of a run too, which is drawn over it as it is over the shape. A neighbour's name that stands on the working
 * shape is read on the green as it is read on the shape.
 */
export const WORK_WASH_ORDER = 44.5
/**
 * And it wears a hairline of the canvas's ink on both its edges, this wide in pixels of the stage, outside its
 * colour: its green is the green of a pull request's tile and of an agent's fill, and the hairline tells the
 * ring from a pile of such tiles and from such a shape.
 */
export const WORK_RING_HAIRLINE_PX = 1
/**
 * A ring of work is not drawn where a readable name stands (offNames.ts), and far zoomed out the names keep
 * their size while the shapes shrink: the names take the ring's place, down to all of it. A shape with work in
 * hand always wears a mark a person can tell: where the names leave less than this
 * share of the ring's circuit, the shape's own ground is washed in the ring's colour (onShape.ts).
 */
export const WORK_MARK_TELLS = 0.5
/**
 * How strong that wash is at the foot of a beat and at its top, of the ring's own strength: it beats as the ring
 * beats, and the shape is seen through it; the work that stands on the shape is drawn over it (`WORK_WASH_ORDER`).
 * Along its rim it wears the ring's hairline at the ring's strength: a green shape washed green is told by that
 * line.
 */
export const WORK_WASH = { foot: 0.5, top: 0.85 } as const
/**
 * Far zoomed out that mark is as small as the shape (15 by 10 px on the largest example at 12 per cent), and the
 * largest thing a shape has on the stage is its own readable name, which keeps its size.
 * Where the ground that is washed is less than `small` pixels of the stage across, the ring draws an
 * outline round that name in its own colour: `gap` pixels outside the name's box, just outside the air a name
 * keeps from a ring (`ROOM_NAME_AIR_PX`), so on no letter of it, and between `foot` and `top` pixels wide as the
 * ring beats (ownName.ts). Pictures of the largest example at 12 and 10 per cent, seen at a third of the window,
 * decided the widths (26 November): a line of 1 px is not found there, one of 2 px is.
 */
export const WORK_NAME_OUTLINE_PX = { small: 24, gap: ROOM_NAME_AIR_PX, foot: 2, top: 3 } as const

/** The soft glow around a selected shape: how far it reaches and how strong it is next to the shape. */
export const GLOW_WIDTH = 16
export const GLOW_OPACITY = 0.5
/**
 * With more shapes than this selected at once, none of them glows: their outlines mark them. One number with the
 * standing halos, which are as many soft bands at the most.
 */
export const GLOW_MAX_SELECTED = HALOS_MOST

/** How wide a zone's pickable border is, inside and outside its outline. */
export const ZONE_GRIP_INSIDE = 12
export const ZONE_GRIP_OUTSIDE = 5

/**
 * A data-flow pulse of full strength scales the shape up by this fraction, lights its border (or, for artwork,
 * its inked lines) by `PULSE_RIM_GLOW` and its fill by `PULSE_GLOW`. The fill carries the shape's name, and a
 * busy shape is lit most of the time, so the fill only brightens as far as the name stays readable on it
 * (measured on the default blue: the label keeps better than 3:1 at the very peak, 3.5:1 on a typical frame;
 * at 0.7 it fell to 1.9:1) and the border does the flashing.
 */
export const PULSE_BUMP = 0.045
/**
 * The swell of a pulse lifts a shape's top by no more than this: a layer stands 24 clear of the tallest shape
 * beneath it (`ROOM_AIR` of model/layerRoom.ts), and a tall shape that swelled by the whole fraction would pass
 * that layer's sheet each time something arrives. Every shape up to 266 tall swells by `PULSE_BUMP` itself.
 */
export const PULSE_RISE_MOST = 12

/** The fraction by which a pulse of full strength scales up a shape that stands this tall. */
export function pulseBump(standing: number): number {
  return Math.min(PULSE_BUMP, PULSE_RISE_MOST / standing)
}

/**
 * The scale a shape that stands this tall is drawn at: swollen by a pulse of this strength, and grown by `grow`
 * while it arrives or leaves. An arrival overshoots the shape's size by 2.8 per cent, of the whole shape as a
 * pulse swells it: whatever swells a shape, and both at once, lifts its top by no more than `PULSE_RISE_MOST`.
 */
export function swollenScale(standing: number, pulse: number, grow: number): number {
  return Math.min((1 + pulse * pulseBump(standing)) * grow, 1 + PULSE_RISE_MOST / standing)
}
export const PULSE_GLOW = 0.12
export const PULSE_RIM_GLOW = 0.9

/** What a pulse lights a shape toward: light enough to show on any fill, including black ones. */
export function pulseLight(fill: Color): Color {
  return mix(fill, '#ffffff', 0.55)
}

/** A shape fainter than this for the moment (arriving, leaving, its layer fading) throws no shadow. */
export const SHADOW_PRESENCE = 0.5

/** A shape that arrives grows from this fraction of its size (docs/ARCHITECTURE.md 4.15)… */
export const ARRIVE_FROM = 0.6
/** …and one that leaves shrinks to this fraction of it while it fades. */
export const LEAVE_TO = 0.86

/**
 * Draw order of the editor-only visuals. They ignore depth, so order decides what is on top: above the
 * diagram, below the selection handles (which start at 1000).
 *
 * `chip` is for the "diagram inside" chip of a shape that is selected or pointed at: handles and connection
 * dots may stand where it is then, and where the chip takes the press it is drawn over them (it still gives
 * way to anything solid in front of it).
 */
export const ORDER = { glow: 880, outline: 900, chip: 1100 } as const

/** Passed as `raycast` to meshes the pointer must pass straight through. */
export function noRaycast(): null {
  return null
}

/**
 * Passed as `raycast` to a shape's group: what is not drawn cannot be pointed at. three.js casts its rays at
 * objects whatever their `visible` says, so a shape that is not there at all yet (one of a batch that has not
 * started to appear, or on a layer that has not been revealed) could be hovered and pressed where it was
 * going to be. An object that answers false here keeps the ray from everything under it as well.
 */
export function raycastIfDrawn(this: Object3D): false | undefined {
  return this.visible ? undefined : false
}

/**
 * True when nothing above an object is hidden. For a pick target that listens for the pointer itself: the
 * ray is cast at it directly, not by way of its shape's group, so it asks.
 */
export function drawnAbove(object: Object3D): boolean {
  for (let o = object.parent; o; o = o.parent) if (!o.visible) return false
  return true
}

/**
 * What lies on the top of a shape (a picture, the plate of a name) stays in front of that top at any distance
 * and from any side; the line of a pen is offset further.
 */
export const ON_THE_TOP = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 } as const
