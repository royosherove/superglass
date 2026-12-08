/**
 * What gives way in the playback bar when the stage has no room for all of it, and where the bar then stands
 * (docs/design/ai-factory-core.md, 1.2: "Bottom centre, where Basic has its flow bar"). Pure: the widths are
 * measured by PlaybackBar.tsx.
 *
 * The bar is never narrower than what is in it, and nothing in it lies over anything else. The scrubber
 * shortens to its least first. Then parts give way, in this order, and none of them is lost: each can still be
 * reached from the bar.
 *
 *   0  all of it: the transport, Send one, the scrubber, where the playhead is in words, speed, follow,
 *      compare, Present, the open view's own buttons;
 *   1  the words go (the status bar says the same, and the scrubber's tooltip does);
 *   2  Send one, Follow and Compare go into a "More" menu;
 *   3  the speeds go into that menu too;
 *   4  the scrubber goes: the transport, the menu, Present and the view's own buttons are left.
 *
 * Present never gives way (docs/design/ai-factory-spec.md, 2.2: it stands in the bar in every view): its width
 * is counted with the second toolbar's at every level.
 *
 * The centre of the stage is worth the words and no more: the bar stands there whenever it can with its
 * scrubber at its least and without its words, clear of the view controls. Controls are never folded away to
 * hold the centre: where the bar cannot stand there with all of them, it stands in the room beside the view
 * controls, as full as that room lets it be.
 */
export type BarLevel = 0 | 1 | 2 | 3 | 4

/** The barest the bar gets. */
export const BAREST: BarLevel = 4

/** The parts of the bar, in px, as they are measured on the screen. */
export interface BarParts {
  /** The bar's own padding and hairlines, left and right together. */
  frame: number
  /** The gap between the bar's parts. */
  gap: number
  /** The first toolbar with everything in it: the transport and Send one. */
  transport: number
  /** What Send one takes of that toolbar: its button and the hairline before it. */
  sendOne: number
  /** The second toolbar with everything in it: speed, follow, compare, Present, the view's own buttons. */
  rest: number
  /** What the second toolbar loses when Follow and Compare give way to the menu's one button. */
  folded: number
  /** What it loses when the speed button goes into the menu too. */
  speed: number
  /** The scrubber at its least. */
  track: number
  /** The words that say where the playhead is, and the gap before them. */
  words: number
}

/** How narrow the bar can be at each level, from all of it (0) to the barest. */
export function barLeasts(parts: BarParts): [number, number, number, number, number] {
  const noWords = parts.frame + parts.transport + parts.gap + parts.track + parts.gap + parts.rest
  const folded = noWords - parts.sendOne - parts.folded
  const noSpeed = folded - parts.speed
  return [noWords + parts.words, noWords, folded, noSpeed, noSpeed - parts.track - parts.gap]
}

export interface BarFit {
  /** What has given way. */
  level: BarLevel
  /** Whether the bar stands at the centre of the stage; otherwise in the room beside the view controls. */
  centred: boolean
}

/** The bar before anything is measured (a test's DOM, a hidden tab): all of it, beside the view controls. */
export const ALL_OF_IT: BarFit = Object.freeze({ level: 0, centred: false })

/**
 * How much of the bar a stage `stage` px wide has room for, and where it stands. `least` is `barLeasts()`;
 * `clear` is what the view controls take at the right of the stage, with their margin and a gap; `margin` is
 * the bar's own margin at the left.
 */
export function fitBar(stage: number, least: readonly number[], clear: number, margin: number): BarFit {
  if (!(stage > 0) || least.length <= BAREST) return ALL_OF_IT
  // At the centre, as much is left free on the left as the view controls take on the right.
  const atCentre = stage - 2 * clear
  if (least[0] <= atCentre) return { level: 0, centred: true }
  if (least[1] <= atCentre) return { level: 1, centred: true }
  const beside = stage - clear - margin
  for (let level = 0; level < BAREST; level++) {
    if (least[level] <= beside) return { level: level as BarLevel, centred: false }
  }
  // Narrower than the barest bar: the bar keeps its width, whatever it then lies over.
  return { level: BAREST, centred: false }
}

/**
 * Where the bar stands before a run is on the stage, when it is Play, Next step, Send one and Present
 * (docs/design/ai-factory-spec.md, 2.2). Nothing in it gives way: it is `width` px wide, whatever the stage. It
 * stands at the centre of the stage when it clears the view controls there, else in the room beside them,
 * where it keeps its width however narrow that room is. `clear` as for `fitBar`.
 */
export function fitFewButtons(stage: number, width: number, clear: number): BarFit {
  if (!(stage > 0) || !(width > 0)) return ALL_OF_IT
  return { level: 0, centred: width <= stage - 2 * clear }
}
