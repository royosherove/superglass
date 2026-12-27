import { describe, expect, it } from 'vitest'
import { TECH } from '../name.mjs'
import { isCarriedWithoutSpaces, withoutSpaces } from './carried'
import { OWN_WORDS_FILE, readOwnWords } from './ownWords'
import { readResourceTypes, RESOURCE_TYPES_FILE } from './resourceTypes'
import { shippedOwnWords, shippedPacks, shippedResourceTypes } from './shipped'

describe("the text of a pack's file as a build carries it", () => {
  it('has no line break and no space between its words, and says what the file says', () => {
    const file = '{\n  "name": "Work queue",\n  "style": { "fill": "#ff9a3d" },\n  "sides": [ 1, 2 ],\n\t"order": 1890\r\n}\n'
    expect(withoutSpaces(file)).toBe('{"name":"Work queue","style":{"fill":"#ff9a3d"},"sides":[1,2],"order":1890}')
  })

  it('keeps every text as it is written: its spaces, a quote inside it and a backslash at its end', () => {
    const file = '{ "hint": "Say \\"go\\" , then wait", "path": "a\\\\", "next": " , " }'
    expect(withoutSpaces(file)).toBe('{"hint":"Say \\"go\\" , then wait","path":"a\\\\","next":" , "}')
  })

  it('keeps every number as it is written', () => {
    expect(withoutSpaces('{ "order": 1e999, "takes": 1.0, "lift": -0 }')).toBe('{"order":1e999,"takes":1.0,"lift":-0}')
  })

  it.each([
    ['two numbers with a space between them, which would read as one', '{ "order": 1 2 }'],
    ['a text that never ends', '{ "name": "Work queue }'],
    ['a file saved with a byte order mark', '﻿{ "name": "Work queue" }'],
    ['an empty file', ''],
  ])('carries a file that is no JSON as it is written, for its reader to say so: %s', (_what, file) => {
    expect(withoutSpaces(file)).toBe(file)
  })

  it('says of every file of the packs that come with the app what the file says, in fewer characters', () => {
    const texts = shippedPacks().flatMap((pack) => [pack.manifest, ...pack.shapes.map((shape) => shape.text)])
    expect(texts.length).toBeGreaterThan(200)
    for (const text of texts) {
      const carried = withoutSpaces(text)
      expect(JSON.parse(carried)).toEqual(JSON.parse(text))
      expect(carried.length).toBeLessThan(text.length)
      expect(carried).not.toMatch(/\n/)
    }
  })

  it('a build carries without its spaces the small file of a pack of builtin/ under every name that it is read under, and each file of its shapes: no file beside them, and none that is not asked as text', () => {
    const APP = '/home/ada/app'
    const PACK = `${APP}/builtin/kiro`
    const carried = [...TECH.packFile.read, 'shapes/agent.json']
    expect(carried.filter((file) => !isCarriedWithoutSpaces(`${PACK}/${file}?raw`))).toEqual([])
    // Another file of the pack, a shape's file one folder deeper, and a small file's name with letters before it, behind it, or in its dot's place.
    const beside = ['README.md', 'icons/agent.svg', 'shapes/more/agent.json', ...TECH.packFile.read.flatMap((name) => [`my-${name}`, `${name}5`, name.replace('.', '-')])]
    expect(beside.filter((file) => isCarriedWithoutSpaces(`${PACK}/${file}?raw`))).toEqual([])
    // The same files asked as what they are, and in a folder that is no pack of builtin/.
    expect(carried.flatMap((file) => [`${PACK}/${file}`, `${APP}/packs/kiro/${file}?raw`, `${APP}/builtin/${file}?raw`]).filter(isCarriedWithoutSpaces)).toEqual([])
  })

  it('a build carries without its spaces the list of resource types of a folder of builtin/, under the name that its reader gives the file, and the reader answers the same', () => {
    const PACK = '/opt/app/builtin/aws'
    expect(isCarriedWithoutSpaces(`${PACK}/${RESOURCE_TYPES_FILE}?raw`)).toBe(true)
    const beside = [`${PACK}/${RESOURCE_TYPES_FILE}`, `${PACK}/my-${RESOURCE_TYPES_FILE}?raw`, `${PACK}/${RESOURCE_TYPES_FILE}5?raw`, `${PACK}/shapes/more/${RESOURCE_TYPES_FILE}?raw`, `/opt/app/packs/aws/${RESOURCE_TYPES_FILE}?raw`]
    expect(beside.filter(isCarriedWithoutSpaces)).toEqual([])
    const text = shippedResourceTypes('aws') ?? ''
    const carried = withoutSpaces(text)
    expect(carried).not.toMatch(/\n/)
    expect(carried.length).toBeLessThan(text.length)
    expect(readResourceTypes(carried)).toEqual(readResourceTypes(text))
    expect(readResourceTypes(carried).fault).toBeUndefined()
  })

  it('a build carries without its spaces the own words of a folder of builtin/, under the name that their reader gives the file, and the reader answers the same', () => {
    const PACK = '/opt/app/builtin/gcp'
    expect(isCarriedWithoutSpaces(`${PACK}/${OWN_WORDS_FILE}?raw`)).toBe(true)
    const beside = [`${PACK}/${OWN_WORDS_FILE}`, `${PACK}/my-${OWN_WORDS_FILE}?raw`, `${PACK}/${OWN_WORDS_FILE}5?raw`, `${PACK}/shapes/more/${OWN_WORDS_FILE}?raw`, `/opt/app/packs/gcp/${OWN_WORDS_FILE}?raw`]
    expect(beside.filter(isCarriedWithoutSpaces)).toEqual([])
    for (const folder of ['cloudflare', 'azure', 'gcp']) {
      const text = shippedOwnWords(folder) ?? ''
      const carried = withoutSpaces(text)
      expect(carried, folder).not.toMatch(/\n/)
      expect(carried.length, folder).toBeLessThan(text.length)
      expect(readOwnWords(carried, folder), folder).toEqual(readOwnWords(text, folder))
      expect(readOwnWords(carried, folder).fault, folder).toBeUndefined()
    }
  })
})
