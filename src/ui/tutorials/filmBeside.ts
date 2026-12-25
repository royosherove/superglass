import type { Box } from '../factory/welcomeOnce'

interface Size {
  width: number
  height: number
}

/**
 * Where a film opens beside a card that has no room for it (./clip.css), in the stage's own pixels: flush against
 * the card and whole on the stage. Right of the card, level with its top; else left of it; else under it, from
 * its left edge; else over it. On a stage where no side holds it whole it opens on the side with more of the
 * stage, as far in as the stage holds it. Pure.
 */
export function filmBeside(card: Box, stage: Size, film: Size): { left: number; top: number } {
  const within = (value: number, most: number): number => Math.max(0, Math.min(value, most))
  const level = within(card.top, stage.height - film.height)
  const along = within(card.left, stage.width - film.width)
  const whole = ({ left, top }: { left: number; top: number }): boolean => left >= 0 && top >= 0 && left + film.width <= stage.width && top + film.height <= stage.height
  const sides = [
    { left: card.right, top: level },
    { left: card.left - film.width, top: level },
    { left: along, top: card.bottom },
    { left: along, top: card.top - film.height },
  ]
  const moreAtRight = stage.width - card.right >= card.left
  return sides.find(whole) ?? { left: within(moreAtRight ? card.right : card.left - film.width, stage.width - film.width), top: level }
}
