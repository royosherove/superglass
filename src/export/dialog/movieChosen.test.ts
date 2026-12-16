import { afterEach, describe, expect, it } from 'vitest'
import { movieOfRun, movieOfStory } from '../../factory/movie/auto'
import { toldStory } from '../../factory/movie/testkit'
import type { Movie } from '../../model/movie'
import { aiSoftwareFactory } from '../../samples/softwareFactory'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { entriesListed, formatList, WHAT_ORDER } from './formats'
import { documentHasMovie, entryWithMovie, movieForDialog, movieOnDialog, openMovieExport, useMovieChosen } from './movieChosen'
import type { MovieOnDialog } from './movieChosen'
import { DEFAULT_SETTINGS, entryListed, entryOnOpen, entryTitle, exportOptions, leadSentence, outputFileName } from './settings'
import type { ExportContext, ExportSettings } from './settings'

const told = toldStory(aiSoftwareFactory(), 'A chat message becomes a release')
const launch = movieOfStory(told.scenario, told.beats, { id: 'mv_1', name: 'Launch film' })
const second: Movie = { ...launch, id: 'mv_2', name: 'The routine' }

function contextOn(movie?: MovieOnDialog): ExportContext {
  return {
    name: 'Order flow', documentName: 'Order flow', stage: { width: 1000, height: 800 }, viewMode: '3d', hasFlow: false, visibleLayers: 2, canDive: true, reveal: false, outOfSight: 0, diagramsInside: 0,
    factory: { scenario: 'Month-end close', motion: 'beats', playback: null, ...(movie ? { movie } : {}) },
  }
}

function chosen(format: ExportSettings['format']): ExportSettings {
  return { ...structuredClone(DEFAULT_SETTINGS), what: 'movie', format }
}

afterEach(() => {
  useUI.getState().openDialog(null)
  useDoc.getState().setMovies([])
  useMovieChosen.setState({ movieId: null, size: null, asked: false })
})

describe('which movie the export dialog is on', () => {
  it('is the movie chosen while the document has it, else the document\'s first, and none in a document with no movie', () => {
    const doc = structuredClone(told.doc)
    if (doc.factory) doc.factory.movies = [launch, second]
    expect(movieOnDialog(doc, 'mv_2')).toBe(second)
    expect(movieOnDialog(doc, null)).toBe(launch)
    expect(movieOnDialog(doc, 'mv_gone')).toBe(launch)
    expect(movieOnDialog(told.doc, 'mv_1')).toBeNull()
  })

  it('is handed to the dialog with what its file is said by: its name, whether it leaves its captions out and whether it plays a run', () => {
    expect(movieForDialog(launch, null)).toEqual({ id: 'mv_1', name: 'Launch film', ...(launch.shape ? { shape: launch.shape } : {}), size: null })
    const run = movieOfRun(told.scenario, { id: 'mv_3', name: 'A day' })
    expect(movieForDialog({ ...run, captions: false }, { width: 1280, height: 720 })).toMatchObject({ id: 'mv_3', name: 'A day', captions: false, run: true, size: { width: 1280, height: 720 } })
    expect(leadSentence(chosen('mp4'), contextOn(movieForDialog(run, null)))).toContain('while the run plays')
    expect(leadSentence(chosen('mp4'), contextOn(movieForDialog(launch, null)))).toContain('while the story is told')
  })

  it('opens the dialog on "The movie" with that movie chosen, from whichever view, until the dialog closes', () => {
    useDoc.getState().setMovies([launch, second])
    openMovieExport('mv_2')
    expect(useUI.getState().dialog).toBe('export')
    expect(useMovieChosen.getState().movieId).toBe('mv_2')
    expect(entryWithMovie(entryOnOpen('build'))).toBe('movie')
    // Asked twice of one opening (React draws a dialog that opens twice): the same answer.
    expect(entryWithMovie(entryOnOpen('simulate'))).toBe('movie')
    useUI.getState().openDialog(null)
    expect(entryWithMovie(entryOnOpen('simulate'))).toBe('results')
    expect(useMovieChosen.getState().movieId).toBe('mv_2')
  })

  it('opens on "The movie" from the Movie view, and on the diagram there while the document has no movie', () => {
    expect(entryOnOpen('movie')).toBe('movie')
    expect(documentHasMovie()).toBe(false)
    expect(entryWithMovie(entryOnOpen('movie'))).toBe('diagram')
    useDoc.getState().setMovies([launch])
    expect(entryWithMovie(entryOnOpen('movie'))).toBe('movie')
    expect(entryWithMovie(entryOnOpen('story'))).toBe('story')
  })
})

describe('"The movie" under "What to export"', () => {
  it('stands after "The story", in a document that has a movie and in no other', () => {
    expect(WHAT_ORDER.indexOf('movie')).toBe(WHAT_ORDER.indexOf('story') + 1)
    expect(entriesListed([], true)).toContain('movie')
    expect(entriesListed(['build', 'story', 'simulate', 'observe', 'bottleneck', 'movie'])).not.toContain('movie')
    expect(entryListed('movie')).toBe(false)
    useDoc.getState().setMovies([launch])
    expect(entryListed('movie')).toBe(true)
  })

  it('offers MP4 first, then WebM and GIF', () => {
    expect(formatList('movie').map((entry) => entry.id)).toEqual(['mp4', 'webm', 'gif'])
    expect(formatList('movie').every((entry) => entry.kind === 'video')).toBe(true)
  })

  it('asks the exporter for the movie the dialog is on, at 1920 x 1080 unless another of its sizes was chosen; a GIF at 960 x 540', () => {
    const movie: MovieOnDialog = { id: 'mv_1', name: 'Launch film', size: null }
    expect(exportOptions(chosen('mp4'), contextOn(movie))).toEqual({ what: 'movie', movie: 'mv_1', width: 1920, height: 1080 })
    expect(exportOptions(chosen('webm'), contextOn({ ...movie, size: { width: 1280, height: 720 } }))).toEqual({ what: 'movie', movie: 'mv_1', width: 1280, height: 720 })
    expect(exportOptions(chosen('gif'), contextOn({ ...movie, size: { width: 1280, height: 720 } }))).toEqual({ what: 'movie', movie: 'mv_1', width: 960, height: 540 })
    expect(exportOptions(chosen('mp4'), contextOn({ ...movie, shape: '1:1' }))).toEqual({ what: 'movie', movie: 'mv_1', width: 1080, height: 1080 })
    expect(exportOptions(chosen('mp4'), contextOn())).toEqual({ what: 'movie' })
  })

  it('is headed by the movie\'s name and names the file after it, whichever scenario is in hand', () => {
    const context = contextOn({ id: 'mv_1', name: 'Launch film', size: null })
    expect(entryTitle(chosen('mp4'), context)).toBe('Launch film')
    expect(outputFileName(chosen('mp4'), context)).toBe('Order flow - Launch film - movie.mp4')
    expect(outputFileName(chosen('gif'), context)).toBe('Order flow - Launch film - movie.gif')
  })

  it('says what MP4 and GIF give, in a sentence, and nothing under WebM, whose row says it', () => {
    for (const format of ['mp4', 'gif'] as const) expect(leadSentence(chosen(format), contextOn())).not.toBe('')
    expect(leadSentence(chosen('webm'), contextOn())).toBe('')
    expect(leadSentence(chosen('mp4'), contextOn())).toContain('MP4 is the format slides take')
  })
})
