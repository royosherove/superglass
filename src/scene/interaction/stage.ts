/**
 * The stage element (the box the canvas fills) as the interaction code sees it: where it is on the page and
 * whether a pointer position or an event target belongs to it. Set by the controller when the scene mounts.
 */

let stage: HTMLElement | null = null

export function setStageElement(element: HTMLElement | null): void {
  stage = element
}

export function stageElement(): HTMLElement | null {
  return stage
}

/** Top-left corner of the stage in client pixels (the overlay that draws the marquee shares its box). */
export function stageOrigin(): { left: number; top: number } {
  const rect = stage?.getBoundingClientRect()
  return { left: rect?.left ?? 0, top: rect?.top ?? 0 }
}

/** True when the event started on the stage itself (and not on a panel or a bar floating over it). */
export function isOnStage(target: EventTarget | null): boolean {
  return !!stage && target instanceof Node && stage.contains(target)
}

/**
 * True when the stage is what lies under a client position. Asks the document rather than comparing rectangles,
 * because toolbars float over the stage and a captured pointer (a finger dragging from the rail) reports its
 * original target, not what is under it.
 */
export function isOverStage(clientX: number, clientY: number): boolean {
  if (!stage) return false
  const under = document.elementFromPoint(clientX, clientY)
  return !!under && stage.contains(under)
}
