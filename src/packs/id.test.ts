import { describe, expect, it } from 'vitest'
import { isExtensionId } from '../extend/id'
import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, conceptById, CONCEPTS } from '../model/defaults'
import { canNameShapes, copiedShapeId, isCopiedShapeId, packOfCopiedShape } from './id'

describe('the id of a copied pack\'s shape', () => {
  it('is "x-", the folder\'s name, one dot and the file\'s name', () => {
    expect(copiedShapeId('hello', 'router')).toBe('x-hello.router')
    expect(isCopiedShapeId('x-hello.router')).toBe(true)
    expect(packOfCopiedShape('x-hello.router')).toBe('hello')
    expect(copiedShapeId('a'.repeat(30), 'b'.repeat(80))).toHaveLength(113)
  })

  it.each(['Hello', 'my pack', 'my_pack', '-hello', 'a.b', '', 'a'.repeat(31), '..', 'a/b', '__proto__'])('is not made of a folder named %j, which says so of itself', (folder) => {
    expect(canNameShapes(folder)).toBe(false)
    expect(copiedShapeId(folder, 'router')).toBeNull()
  })

  it.each(['Router', 'a.b', '../x', 'a/b', '', '-a', 'b'.repeat(81), '__proto__', 'constructor.x'])('is not made of a file named %j', (file) => {
    expect(copiedShapeId('hello', file)).toBeNull()
  })

  it.each(['hello.router', 'x-hello', 'x-hello.', 'x-.router', 'x-hello.router.more', 'x-hello..router', 'x-hello/router', 'x-hello.router/..', 'X-hello.router', 'x-hello.router\n', ' x-hello.router', '', undefined])(
    'is told from %j, which is none: a text of this one pattern, with no path in it',
    (value) => {
      expect(isCopiedShapeId(value)).toBe(false)
      expect(packOfCopiedShape(value ?? '')).toBeNull()
    },
  )

  it('is no id of a shape of the app\'s own, and no extension\'s: none of those holds a dot', () => {
    const own = [...CONCEPTS, ...AWS_CONCEPTS, ...AWS_RESOURCE_CONCEPTS].map((concept) => concept.id)
    expect(own.length).toBeGreaterThan(900)
    expect(own.filter((id) => id.includes('.') || isCopiedShapeId(id))).toEqual([])
    expect(isExtensionId('x-hello.router')).toBe(false)
    expect(isCopiedShapeId('x-hello')).toBe(false)
  })

  it('is no name that every object has, whatever the folder and the file are called, and neither is an id of the app\'s own', () => {
    const ofEveryObject = Object.getOwnPropertyNames(Object.prototype)
    expect(ofEveryObject).toContain('constructor')
    expect(copiedShapeId('hello', 'constructor')).toBe('x-hello.constructor')
    expect(copiedShapeId('constructor', 'router')).toBe('x-constructor.router')
    for (const name of ofEveryObject) {
      for (const id of [copiedShapeId('hello', name), copiedShapeId(name, 'router'), copiedShapeId(name, name)]) expect(id === null || !ofEveryObject.includes(id)).toBe(true)
      expect(conceptById(name)).toBeUndefined()
    }
    expect([...CONCEPTS, ...AWS_CONCEPTS, ...AWS_RESOURCE_CONCEPTS].filter((concept) => ofEveryObject.includes(concept.id))).toEqual([])
  })

  it('names its pack whatever the file is called: two packs cannot make one id', () => {
    expect(copiedShapeId('a', 'b-c')).not.toBe(copiedShapeId('a-b', 'c'))
    expect(packOfCopiedShape('x-a-b.c')).toBe('a-b')
    expect(packOfCopiedShape('x-a.b-c')).toBe('a')
  })
})
