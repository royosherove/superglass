import { describe, expect, it } from 'vitest'
import { NAME } from '../../name.mjs'
import { STRANGERS_NAME_ALONE, strangersName, TURNS_OR_BREAKS } from '../../testing/strangersName'
import { keeping } from './keeping'
import type { BrowserCopy, KeepingFacts, WorkspaceState } from './keeping'

function facts(patch: Partial<KeepingFacts> = {}): KeepingFacts {
  return { dirty: false, browserCopy: 'kept', hasFile: false, ...patch }
}

describe('keeping: where the diagram on the stage is kept', () => {
  it('says nothing alarming, and nothing untrue, before anything has changed', () => {
    // First run: storage is empty and there is nothing to save. "All changes saved" would be a claim.
    expect(keeping(facts())).toMatchObject({ place: 'browser', tone: 'quiet', label: 'No changes yet' })
  })

  it('says the browser has it once there are changes, and that a file does not', () => {
    const state = keeping(facts({ dirty: true }))
    expect(state).toMatchObject({ place: 'browser', tone: 'quiet', label: 'Kept in this browser' })
    expect(state.detail).toContain('a reload loses nothing')
    expect(state.detail).toContain('It is not saved to a file')
  })

  it('tells the three sessions of finding files-6 apart: kept, example link, storage blocked', () => {
    const labels = (['kept', 'example', 'unavailable'] as BrowserCopy[]).map((browserCopy) => keeping(facts({ dirty: true, browserCopy })))
    expect(labels.map((s) => s.tone)).toEqual(['quiet', 'risk', 'risk'])
    expect(labels.map((s) => s.label)).toEqual(['Kept in this browser', 'Not kept: save to a file', 'Not kept: save to a file'])
    // The reason differs, and each ends with what to do.
    expect(labels[1].detail).toContain('opened from a link')
    expect(labels[2].detail).toContain('not letting Superglass keep your work')
    for (const state of labels.slice(1)) {
      expect(state.place).toBe('nowhere')
      expect(state.detail).toContain('will be lost when this tab closes')
      expect(state.detail).toContain('Save it to a file')
    }
  })

  it('warns that nothing will be kept before the first change, without raising its voice', () => {
    for (const browserCopy of ['example', 'full', 'unavailable'] as BrowserCopy[]) {
      expect(keeping(facts({ browserCopy }))).toMatchObject({ place: 'nowhere', tone: 'quiet', label: 'Changes will not be kept' })
    }
    expect(keeping(facts({ browserCopy: 'full', dirty: true })).detail).toContain('too large to keep in this browser')
  })

  it('says the browser kept it when the diagram came back after a reload, and claims nothing about a file (files-6)', () => {
    // Saved to a file, then reloaded: no changes since, and the name of the file is gone with the page.
    const back = keeping(facts({ restored: true }))
    expect(back).toMatchObject({ place: 'browser', tone: 'quiet', label: 'Kept in this browser' })
    expect(back.untouched).toBeUndefined()
    expect(back.detail).toContain('as this browser kept it')
    expect(back.detail).not.toContain('not saved to a file')
    // Changed since: the usual words. Saved again: the file is the place.
    expect(keeping(facts({ restored: true, dirty: true })).label).toBe('Kept in this browser')
    expect(keeping(facts({ restored: true, hasFile: true })).label).toBe('Saved to a file')
    // Where the browser keeps nothing, that still comes first.
    expect(keeping(facts({ restored: true, browserCopy: 'unavailable' })).label).toBe('Changes will not be kept')
  })

  it('names the file as the place once it is saved, and says when there are changes since', () => {
    const saved = keeping(facts({ hasFile: true, fileName: 'Checkout.superglass.json' }))
    expect(saved).toMatchObject({ place: 'file', tone: 'safe', label: 'Saved to a file' })
    expect(saved.detail).toBe('Everything in this diagram is in “Checkout.superglass.json”.')
    expect(keeping(facts({ hasFile: true })).detail).toBe('Everything in this diagram is in the file.')

    const changed = keeping(facts({ hasFile: true, fileName: 'Checkout.superglass.json', dirty: true }))
    expect(changed).toMatchObject({ place: 'browser', tone: 'quiet', label: 'Changes not in the file yet' })
    expect(changed.detail).toContain('kept in this browser, but not in “Checkout.superglass.json”')
  })

  it('says the file’s name as a sentence says the one file that it names: on one line, cut, between marks', () => {
    const fileName = strangersName('.superglass.json')
    const saved = keeping(facts({ hasFile: true, fileName })).detail
    const changed = keeping(facts({ hasFile: true, fileName, dirty: true })).detail
    expect(saved).toBe(`Everything in this diagram is in ${STRANGERS_NAME_ALONE}.`)
    expect(changed).toBe(`Your changes since the last save are kept in this browser, but not in ${STRANGERS_NAME_ALONE}. Save to write them to it.`)
    expect(`${saved} ${changed}`).not.toMatch(TURNS_OR_BREAKS)
  })

  it('keeps a name that holds a sentence of its own between marks that the name cannot close, and says “the file” of a name that shows nothing', () => {
    const saved = (fileName: string): string => keeping(facts({ hasFile: true, fileName })).detail
    expect(saved('Plan.json. A sentence ”of its own“.json')).toBe('Everything in this diagram is in “Plan.json. A sentence ’of its own‘.json”.')
    expect(saved('\u202e \u2028')).toBe('Everything in this diagram is in the file.')
  })

  it('treats a saved file as safe whatever the browser holds, and changes since as at risk when it holds nothing', () => {
    expect(keeping(facts({ hasFile: true, browserCopy: 'example' }))).toMatchObject({ place: 'file', tone: 'safe' })
    expect(keeping(facts({ hasFile: true, browserCopy: 'unavailable', dirty: true }))).toMatchObject({
      place: 'nowhere',
      tone: 'risk',
      label: 'Not kept: save to a file',
    })
  })

  it('warns when the browser copy has lost its pictures', () => {
    const state = keeping(facts({ dirty: true, browserCopy: 'withoutPictures' }))
    expect(state).toMatchObject({ place: 'browser', tone: 'risk', label: 'Kept without its pictures' })
    expect(state.detail).toContain('so you do not lose them')
    // With nothing changed since a save, the file has the pictures.
    expect(keeping(facts({ hasFile: true, browserCopy: 'withoutPictures' })).tone).toBe('safe')
  })

  it('puts a workspace diagram first: saved, saving, could not be saved', () => {
    const by = (workspace: WorkspaceState) => keeping(facts({ workspace, dirty: true, browserCopy: 'example' }))
    expect(by('saved')).toMatchObject({ place: 'workspace', tone: 'safe', label: 'Saved to the workspace' })
    expect(by('unsaved')).toMatchObject({ place: 'workspace', tone: 'busy', label: 'Saving to the workspace' })
    expect(by('saving')).toMatchObject({ place: 'workspace', tone: 'busy', label: 'Saving to the workspace' })
    expect(by('loading')).toMatchObject({ place: 'workspace', tone: 'busy', label: 'Opening from the workspace' })
    const failed = by('error')
    expect(failed).toMatchObject({ place: 'workspace', tone: 'risk', label: 'Could not save to the workspace' })
    expect(failed.detail).toContain('It will be tried again')
    expect(failed.detail).toContain('Save it to a file to be safe')
    expect(keeping(facts({ workspace: null, dirty: true })).place).toBe('browser')
  })

  it('says of a save that the workspace refused that the changes are not in the workspace, then the workspace’s own sentence, then to save a file, under the label and in the colour of a save that failed: its own words say nothing of trying or of the local server, and a sentence that ends in no full stop gets one', () => {
    const failed = keeping(facts({ workspace: 'error' }))
    const refusedWith = (refused: string | null): ReturnType<typeof keeping> => keeping(facts({ workspace: 'error', refused }))
    const sentence = 'The plan has two files in the workspace: rename one of them.'
    expect(refusedWith(sentence)).toEqual({ ...failed, detail: `Your latest changes are not in the workspace. ${sentence} Save it to a file to be safe.` })
    expect(refusedWith('Is the plan too large?').detail).toBe('Your latest changes are not in the workspace. Is the plan too large? Save it to a file to be safe.')
    expect(refusedWith('The plan is too large!').detail).toBe('Your latest changes are not in the workspace. The plan is too large! Save it to a file to be safe.')
    expect(refusedWith('plan.json cannot be opened: permission denied').detail).toBe('Your latest changes are not in the workspace. plan.json cannot be opened: permission denied. Save it to a file to be safe.')
    // Where the workspace refused nothing, the words are those of a save that got no answer.
    expect(refusedWith(null)).toEqual(failed)
    expect(failed.detail).toBe(`Your latest changes did not reach the local ${NAME.display} server. It will be tried again. Save it to a file to be safe.`)
  })

  it('writes every state as plain sentences: short label, no shouting, a full stop at the end of the detail', () => {
    const copies: BrowserCopy[] = ['kept', 'withoutPictures', 'example', 'full', 'unavailable']
    const workspaces: Array<WorkspaceState | null> = [null, 'loading', 'unsaved', 'saving', 'saved', 'error']
    for (const browserCopy of copies) {
      for (const workspace of workspaces) {
        for (const dirty of [false, true]) {
          for (const hasFile of [false, true]) {
            const state = keeping({ dirty, browserCopy, hasFile, workspace })
            expect(state.label.length, state.label).toBeLessThanOrEqual(32)
            expect(state.label).toMatch(/^[A-Z][^.!]*$/)
            // A sentence begins with a capital letter, or with the product's name as it is written.
            expect(/^[A-Z]/.test(state.detail) || state.detail.startsWith(NAME.display), state.detail).toBe(true)
            expect(state.detail).toMatch(/^.*\.$/)
            expect(`${state.label} ${state.detail}`.replaceAll(NAME.display, '')).not.toMatch(/[·→]|\b[A-Z]{4,}\b/)
            // Only the states that lose work take the warning colour.
            const losing = workspace ? workspace === 'error' : dirty && browserCopy !== 'kept'
            expect(state.tone === 'risk', `${state.label} (${browserCopy}, ${workspace}, ${dirty}, ${hasFile})`).toBe(losing)
          }
        }
      }
    }
  })
})

/* A practice drawing (a tutorial runs on one; src/persistence/practice.ts). */
describe('keeping: a practice drawing says what it is', () => {
  const PRACTICE = {
    place: 'nowhere',
    tone: 'quiet',
    untouched: true,
    label: 'Practice drawing',
    detail: 'This is a practice drawing: nothing you change in it is kept.',
  }

  it('says "Practice drawing" and that nothing is kept, changed or not, and never in the warning colour', () => {
    expect(keeping(facts({ browserCopy: 'practice' }))).toEqual(PRACTICE)
    expect(keeping(facts({ browserCopy: 'practice', dirty: true }))).toEqual(PRACTICE)
    // Changed since it was saved to a file: still a practice drawing, and still nobody's work.
    expect(keeping(facts({ browserCopy: 'practice', dirty: true, hasFile: true, fileName: 'Practice.superglass.json' }))).toEqual(PRACTICE)
    expect(keeping(facts({ browserCopy: 'practice', restored: true }))).toEqual(PRACTICE)
  })

  it('names the file as the place once it is saved to one with nothing changed since, as for an example', () => {
    const saved = facts({ hasFile: true, fileName: 'Practice.superglass.json' })
    expect(keeping({ ...saved, browserCopy: 'practice' })).toEqual(keeping({ ...saved, browserCopy: 'example' }))
    expect(keeping({ ...saved, browserCopy: 'practice' })).toMatchObject({ place: 'file', tone: 'safe', label: 'Saved to a file' })
  })

  it('gives way to a workspace diagram, as every other state does', () => {
    expect(keeping(facts({ browserCopy: 'practice', dirty: true, workspace: 'saved' })).label).toBe('Saved to the workspace')
  })

  it('is written as every state is: a short label, plain sentences, a full stop', () => {
    for (const dirty of [false, true]) {
      for (const hasFile of [false, true]) {
        const state = keeping({ dirty, browserCopy: 'practice', hasFile })
        expect(state.label.length, state.label).toBeLessThanOrEqual(32)
        expect(state.label).toMatch(/^[A-Z][^.!]*$/)
        expect(state.detail).toMatch(/^[A-Z].*\.$/)
        expect(`${state.label} ${state.detail}`).not.toMatch(/[·→]|\b[A-Z]{4,}\b/)
        expect(state.tone).not.toBe('risk')
      }
    }
  })

  it('leaves an example from a link saying what it said, word for word', () => {
    expect(keeping(facts({ browserCopy: 'example' }))).toEqual({
      place: 'nowhere',
      tone: 'quiet',
      untouched: true,
      label: 'Changes will not be kept',
      detail: 'This example was opened from a link, so what you change in it is not kept in this browser. Save it to a file to keep what you change.',
    })
    expect(keeping(facts({ browserCopy: 'example', dirty: true }))).toEqual({
      place: 'nowhere',
      tone: 'risk',
      label: 'Not kept: save to a file',
      detail:
        'This example was opened from a link, so what you change in it is not kept in this browser. Your changes will be lost when this tab closes. Save it to a file to keep them.',
    })
  })
})
