/**
 * How long words take to read (docs/design/ai-factory-spec.md, 5.3): what playing in steps rests on a beat for.
 * Pure: no React, no stores.
 */

/** How long a caption takes to read, in seconds: 1 and 1 for every 17 characters, between 1.5 and 9. */
export function readingSeconds(text: string): number {
  const characters = typeof text === 'string' ? [...text.trim()].length : 0
  return Math.min(9, Math.max(1.5, 1 + characters / 17))
}
