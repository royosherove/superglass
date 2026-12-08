import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/*
 * Where the app mounts the run bar (src/App.tsx): once, under the ONE answer of whether that part is on screen
 * (`usePartsShown`, ../modes/parts.ts) and under nothing beside it. The simple UI's Build does without the bar
 * until a run is on the stage by that answer, which the foot line, the card that steps a piece of work and the
 * speed's sentence ask too (./runBar.test.tsx): a second condition at the mount would let them say otherwise.
 * Held from the file's text, as ../runDebug/mount.test.ts holds the card's place after the bar.
 */

const app = readFileSync(new URL('../../App.tsx', import.meta.url), 'utf8')

describe('the run bar, on the page', () => {
  it('is mounted once, by the answer of the window’s parts and by nothing beside it', () => {
    expect(app.split('<PlaybackBar />')).toHaveLength(2)
    expect(app).toContain('const shown = usePartsShown()')
    expect(app).toMatch(/\{shown\('playbackBar'\) && \(\s*<Boundary name="Playback controls">\s*<PlaybackBar \/>/)
  })
})
