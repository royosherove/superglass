import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { STAGE_PARTS } from './stageParts'

/**
 * The plate finds what it keeps off by marks that other seats' components write. Each is held here to the file
 * that draws it: a mark that is renamed there would leave the plate with nothing to measure, and it would
 * stand on the view's card again with every other test green.
 */

/** What each component writes into the page for the mark the plate reads, and the file it is written in. */
const DRAWN_BY: Record<keyof typeof STAGE_PARTS, { file: string; writes: string }> = {
  stage: { file: 'src/App.tsx', writes: 'className="app__stage"' },
  side: { file: 'src/App.tsx', writes: 'className="app__side"' },
  crumbs: { file: 'src/ui/chrome/DiagramBreadcrumb.tsx', writes: 'data-testid="diagram-breadcrumb"' },
  card: { file: 'src/ui/factory/StageCard.tsx', writes: 'data-testid="stage-card"' },
  corner: { file: 'src/ui/extend/OfferCardBody.tsx', writes: 'className="xt-corner"' },
}

/** The mark as a selector finds it: `.name` for a class, `[data-testid="name"]` for a test id. */
function selectorOf(writes: string): string {
  const [attribute, name] = writes.replace(/"/g, '').split('=')
  return attribute === 'className' ? `.${name}` : `[${attribute}="${name}"]`
}

describe('the marks the plate finds the parts of the screen by', () => {
  it.each(Object.entries(DRAWN_BY))('%s is written by the component that draws it', (part, { file, writes }) => {
    expect(STAGE_PARTS[part as keyof typeof STAGE_PARTS]).toBe(selectorOf(writes))
    expect(readFileSync(file, 'utf8')).toContain(writes)
  })
})
