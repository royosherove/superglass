import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as shipped from '../shipped'
import { AWS_FOLDER, folderDoors, withoutAws } from './withoutAws'

const FOLDERS = readdirSync(resolve(import.meta.dirname, '../../../builtin')).sort()
const OTHERS = FOLDERS.filter((folder) => folder !== AWS_FOLDER)

/** What every door that takes a folder answers for each of these folders, by the door's name. */
function answers(doors: object, folders: string[]): Record<string, Array<string | undefined>> {
  const asked = doors as Record<string, (folder: string) => string | undefined>
  return Object.fromEntries(folderDoors(shipped).map((name) => [name, folders.map((folder) => asked[name](folder))]))
}

const ids = (doors: typeof shipped): string[] => doors.shippedPacks().map((pack) => pack.id)

describe('the doors of the packs in a copy without the folder of AWS', () => {
  it('are each a door that takes a folder, or the list of packs', () => {
    expect(folderDoors(shipped)).toContain('shippedTable')
    expect(Object.keys(shipped).filter((name) => !folderDoors(shipped).includes(name))).toEqual(['shippedPacks'])
  })

  it('have nothing for the folder of AWS, whichever door is asked', () => {
    expect(Object.values(answers(shipped, [AWS_FOLDER])).flat().some((text) => text !== undefined)).toBe(true)
    expect(Object.values(answers(withoutAws(shipped), [AWS_FOLDER])).flat().filter((text) => text !== undefined)).toEqual([])
  })

  it('answer for every other folder as they did', () => {
    expect(OTHERS).toContain('gcp')
    expect(answers(withoutAws(shipped), OTHERS)).toEqual(answers(shipped, OTHERS))
  })

  it('list every pack but that one, in the same order', () => {
    expect(ids(withoutAws(shipped))).toEqual(ids(shipped).filter((id) => id !== AWS_FOLDER))
    expect(ids(shipped)).toContain(AWS_FOLDER)
  })

  it('answer as they did while the pack is said to be there, asked at each call', () => {
    let away = false
    const doors = withoutAws(shipped, () => away)
    expect([answers(doors, FOLDERS), ids(doors)]).toEqual([answers(shipped, FOLDERS), ids(shipped)])
    away = true
    expect([doors.shippedTable(AWS_FOLDER), ids(doors).includes(AWS_FOLDER)]).toEqual([undefined, false])
  })
})
