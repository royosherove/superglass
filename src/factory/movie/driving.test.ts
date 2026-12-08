import { describe, expect, it } from 'vitest'
import { driveByMovie, showFilmOf, filmShowsCaptions, movieDrives } from './driving'

describe('a movie drives the camera', () => {
  it('is so while the driver says so, and not before or after', () => {
    expect(movieDrives()).toBe(false)
    driveByMovie(true)
    expect(movieDrives()).toBe(true)
    driveByMovie(false)
    expect(movieDrives()).toBe(false)
  })
})

describe('the captions of the film on the stage', () => {
  it('are shown where no film is on the stage, and for a movie that does not leave them out', () => {
    expect(filmShowsCaptions()).toBe(true)
    const off = showFilmOf(() => ({}))
    expect(filmShowsCaptions()).toBe(true)
    off()
  })

  it('are left out while the movie on the stage says `captions: false`, as it says it at that moment', () => {
    let movie: { captions?: boolean } | null = { captions: false }
    const off = showFilmOf(() => movie)
    expect(filmShowsCaptions()).toBe(false)
    movie = { captions: true }
    expect(filmShowsCaptions()).toBe(true)
    movie = null
    expect(filmShowsCaptions()).toBe(true)
    off()
  })

  it('are the film\'s that was there before, once a second film is taken off again (an export from the Movie view)', () => {
    const view = showFilmOf(() => ({ captions: false }))
    const exported = showFilmOf(() => ({}))
    expect(filmShowsCaptions()).toBe(true)
    exported()
    expect(filmShowsCaptions()).toBe(false)
    view()
    expect(filmShowsCaptions()).toBe(true)
  })

  it('stay the later film\'s where the earlier one is taken off first (the Movie view leaves while its export films)', () => {
    const view = showFilmOf(() => ({}))
    const exported = showFilmOf(() => ({ captions: false }))
    view()
    expect(filmShowsCaptions()).toBe(false)
    view()
    expect(filmShowsCaptions()).toBe(false)
    exported()
    expect(filmShowsCaptions()).toBe(true)
  })
})
