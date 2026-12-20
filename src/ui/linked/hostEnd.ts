/**
 * THE END OF A HOST'S NAME, IN VIEW. A long name breaks over several rows, and its last labels say whose host it
 * is. Where the body of a dialog scrolls, those rows may lie outside what a person sees of it.
 */

/** What scrolls `el`: the nearest thing around it whose content moves up and down. */
function scrollerOf(el: Element): Element | null {
  for (let around = el.parentElement; around; around = around.parentElement) {
    const overflow = getComputedStyle(around).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return around
  }
  return null
}

/**
 * Whether a person sees the end of a host's name: the last row of `host`, and everything down to the foot of
 * `block`, which holds the name and what is said of it. Where they do not, the body scrolls until the foot of
 * the block stands at the foot of what is in view, and the answer is no.
 */
export function hostEndShown(host: Element | null, block: Element | null): boolean {
  const view = block && scrollerOf(block)
  if (!host || !block || !view) return true
  const seen = view.getBoundingClientRect()
  const name = host.getBoundingClientRect()
  const foot = block.getBoundingClientRect().bottom
  // The last row of the name with the padding under it: two font sizes, or the whole line where it is lower.
  const row = Math.min(name.height, 2 * (parseFloat(getComputedStyle(host).fontSize) || 0))
  if (name.bottom - row >= seen.top - 1 && foot <= seen.bottom + 1) return true
  view.scrollTop += foot - seen.bottom
  return false
}
