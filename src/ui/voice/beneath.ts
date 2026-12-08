import type { RoomBox } from '../../stageRoom'

/** How far round its place the sign still draws (its shadow): that much of it is kept beside what lies on it. */
const ROUND_IT = 64

const rightOf = (box: RoomBox): number => box.x + box.width
const bottomOf = (box: RoomBox): number => box.y + box.height

/** What of a box lies outside another: four boxes at the most, none on another. */
function outside(box: RoomBox, other: RoomBox): RoomBox[] {
  const left = Math.max(box.x, other.x)
  const right = Math.min(rightOf(box), rightOf(other))
  const top = Math.max(box.y, other.y)
  const bottom = Math.min(bottomOf(box), bottomOf(other))
  if (left >= right || top >= bottom) return [box]
  const beside = { y: top, height: bottom - top }
  return [
    { x: box.x, y: box.y, width: box.width, height: top - box.y },
    { x: box.x, y: bottom, width: box.width, height: bottomOf(box) - bottom },
    { ...beside, x: box.x, width: left - box.x },
    { ...beside, x: right, width: rightOf(box) - right },
  ].filter((piece) => piece.width > 0 && piece.height > 0)
}

/** A box on whole px that holds the given one: a sign cut a part of a px short would paint a hair over the thing's edge. */
function onWholePx(box: RoomBox): RoomBox {
  const x = Math.floor(box.x)
  const y = Math.floor(box.y)
  return { x, y, width: Math.ceil(rightOf(box)) - x, height: Math.ceil(bottomOf(box)) - y }
}

/**
 * THE SIGN BENEATH WHAT LIES ON IT. While the sign keeps its place and things that take
 * a press lie on it (the phases' window dropped there, until the room rests), the sign is CUT where they cover
 * it: the thing shows whole, as if the sign were drawn beneath it, and a press there is the thing's, because a
 * cut part meets no pointer; what shows of the sign beside them takes its presses as before. The sign stands in
 * the page's overlay and such a thing in the stage's own, under it: no order of layers puts the sign beneath.
 * Answers the `clip-path` of the sign's place, in px from the place's corner: every part of the place and of
 * what it draws round itself that no thing covers; '' where nothing lies on it.
 */
export function cutBeneath(place: RoomBox, over: readonly RoomBox[]): string {
  if (over.length === 0) return ''
  const whole: RoomBox = { x: -ROUND_IT, y: -ROUND_IT, width: place.width + 2 * ROUND_IT, height: place.height + 2 * ROUND_IT }
  const fromItsCorner = over.map((box) => onWholePx({ ...box, x: box.x - place.x, y: box.y - place.y }))
  const shown = fromItsCorner.reduce((pieces, cover) => pieces.flatMap((piece) => outside(piece, cover)), [whole])
  // A sign covered whole has no part to draw: a path of no area cuts all of it.
  const parts = shown.map((piece) => `M${piece.x} ${piece.y}H${rightOf(piece)}V${bottomOf(piece)}H${piece.x}Z`)
  return `path("${parts.length > 0 ? parts.join('') : 'M0 0Z'}")`
}
