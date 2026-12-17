import { describe, expect, it } from 'vitest'
import { graphHead, head } from './head'

describe('the head that tells a DOT file', () => {
  it.each([
    ['digraph {', 'a digraph with no name'],
    ['graph {', 'a graph with no name'],
    ['graph TD {', 'a graph named TD'],
    ['graph\n{', 'a brace on the next line'],
    ['// made by a tool\n# line 1\n/* a block\n comment */ strict digraph deps {', 'three comments, then strict'],
    ['DiGraph "graph" {', 'any letter case and a quoted keyword as the name'],
    ['digraph <<b>x</b>> {', 'a name between angle brackets'],
    ['graph 12 {', 'a number as the name'],
    ['  \t\r\n digraph g{a->b}', 'blanks before it and no blank before the brace'],
  ])('says yes to %j (%s)', (text) => {
    expect(head(text)).toBe(true)
  })

  it.each([
    ['graph TD\n  A-->B', 'a flowchart of another tool: no brace after the one name'],
    ['graph TD; A-->B{Decide}', 'a brace that comes after a statement'],
    ['flowchart of our release {', 'a note'],
    ['digraph a b {', 'two names'],
    ['/* a comment that the first bytes cut', 'an open comment'],
    ['digraph "never closed {', 'an open quote'],
    ['strict {', 'strict alone'],
    ['strict strict graph {', 'strict twice'],
    ['', 'nothing'],
    ['{ a -> b }', 'braces alone'],
  ])('says no to %j (%s)', (text) => {
    expect(head(text)).toBe(false)
  })

  it('answers whether the graph is strict and directed, and where its name and its statements begin', () => {
    expect(graphHead('strict graph g { a }')).toEqual({ strict: true, directed: false, name: 13, body: 16 })
    expect(graphHead('x digraph { a }', 1)).toEqual({ strict: false, directed: true, name: 10, body: 11 })
  })

  it('does not copy a word of a megabyte to see that it is no keyword', () => {
    expect(head(`${'g'.repeat(1_048_576)} {`)).toBe(false)
  })
})
