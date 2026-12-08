/**
 * Where the going out of a diagram is said for a screen reader: a region of its own at the end of the page,
 * polite and read whole, made the first time something is said. The stage's own region (`StageStatus`) says
 * what the stage shows by its own rule; this says the one sentence that rule does not know: what was left,
 * and that "Go back" returns.
 */

let region: HTMLElement | null = null

/** Says one sentence in the region; the same sentence twice in a row is said twice. */
export function sayLeft(sentence: string): void {
  if (!region) {
    region = document.createElement('div')
    region.className = 'chrome-sr-only'
    region.setAttribute('role', 'status')
    region.setAttribute('aria-live', 'polite')
    region.setAttribute('aria-atomic', 'true')
    region.dataset.testid = 'inside-left-status'
    document.body.appendChild(region)
  }
  // Emptied first: a reader says a region again only when its text changed.
  region.textContent = ''
  region.textContent = sentence
}
