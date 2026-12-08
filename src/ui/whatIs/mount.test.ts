import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/*
 * The card is mounted by one line of the app (src/App.tsx), which other seats write in as well: held from the
 * file's text, so that a line that is lost is seen at once.
 */

const APP = readFileSync(new URL('../../App.tsx', import.meta.url), 'utf8')

describe('the card that says what a shape is, in the app', () => {
  it('is imported by the app', () => {
    expect(APP).toContain("import { WhatIsCard } from './ui/whatIs/WhatIsCard'")
  })

  it('is mounted once, in the stage’s overlay, whether or not the interface is shown', () => {
    const overlay = APP.indexOf('<div className="app__overlay">')
    const interfaceShown = APP.indexOf('{showUI && (', overlay)
    const mounted = APP.indexOf('<WhatIsCard />')

    expect(APP.split('<WhatIsCard />')).toHaveLength(2)
    expect(overlay).toBeGreaterThan(-1)
    // Before the part that is there only with the interface: someone who presents has the card too.
    expect(mounted).toBeGreaterThan(overlay)
    expect(mounted).toBeLessThan(interfaceShown)
  })
})
