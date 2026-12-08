import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/*
 * Where the app mounts the card that steps a piece of work (two lines of src/App.tsx): in the stage's overlay,
 * AFTER the playback bar it stands on, and so after a tutorial's card in the order of Tab. Mounted before them,
 * the key that goes from bar to bar landed on this card's first button, and the keyboard no longer came to
 * "Next" on a tutorial's card. Held from the file's text, as src/ui/layerSign/mount.test.ts holds its own two lines.
 */

const app = readFileSync(new URL('../../App.tsx', import.meta.url), 'utf8')

describe('the card that steps a piece of work, on the page', () => {
  it('is imported by the app from this folder', () => {
    expect(app).toContain("import { RunDebugCard } from './ui/runDebug/RunDebugCard'")
  })

  it('is mounted once, in the overlay of the stage, after the tutorial’s card and after the playback bar', () => {
    expect(app.split('<RunDebugCard />')).toHaveLength(2)
    const overlay = app.indexOf('<div className="app__overlay">')
    const mount = app.indexOf('<RunDebugCard />')
    expect(overlay).toBeGreaterThan(-1)
    expect(mount).toBeGreaterThan(app.indexOf('<TutorialLayer />', overlay))
    expect(mount).toBeGreaterThan(app.indexOf('<PlaybackBar />', overlay))
  })
})
