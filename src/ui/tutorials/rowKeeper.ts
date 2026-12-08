import type { WelcomePlace } from '../factory/welcomeOnce'

/**
 * The card's row, kept for the stage's fit while the card stands beside a ring: an empty box in the stage's
 * overlay that says, as the card does, that it floats there (`data-stage-bar`). The stage frames the drawing
 * clear of it, so the drawing stays where it is when the card leaves its row.
 */
export function rowKeeper(overlay: HTMLElement): HTMLElement {
  const keeper = document.createElement('div')
  keeper.className = 'tutorial-row'
  keeper.dataset.stageBar = ''
  keeper.dataset.tutorialRow = ''
  keeper.setAttribute('aria-hidden', 'true')
  overlay.append(keeper)
  return keeper
}

/** Lays the keeper where the card's row is, as tall as the card is at the row's width. */
export function layRow(keeper: HTMLElement, row: WelcomePlace, heightAt: (width: number) => number): void {
  const style = `left:${row.left}px;top:${row.top}px;width:${row.width}px;height:${heightAt(row.width)}px`
  // Written only when it changes: the page hands a style back in its own spelling, so what was laid is kept as it was written.
  if (keeper.dataset.tutorialRow === style) return
  keeper.dataset.tutorialRow = style
  keeper.style.cssText = style
}
