import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { applyOps } from '../ops'

/**
 * One small drawing and the ways a hand writes into its file, for the rows that hold what `bow: null` of
 * `updateConnector` does about a bend that only the file says: a cannery of three bars (the band from Orchard is
 * bent by `GOOD_BEND`, the band to Jars is straight), a boiler beside them whose connector `STEAM` is no band, a
 * loading bay with a diagram inside it that holds one connector `CRANE`, and as many plain pipes as a row asks.
 */
export function cannery(pipes = 0): ArchDocument {
  return applyOps(createDocument('Cannery'), [
    { op: 'setSankey', links: [{ from: 'Orchard', to: 'Cannery', value: 90 }, { from: 'Cannery', to: 'Jars', value: 55 }] },
    { op: 'addShape', label: 'Boiler', id: 'boiler' },
    { op: 'connect', from: 'Cannery', to: 'boiler', id: STEAM },
    { op: 'updateConnector', connector: { from: 'Orchard', to: 'Cannery' }, bow: GOOD_BEND },
    { op: 'addShape', label: 'Loading bay', id: 'bay' },
    { op: 'createSubDiagram', shape: 'bay', name: INSIDE },
    { op: 'addShape', label: 'Ramp', id: 'ramp', diagram: INSIDE },
    { op: 'addShape', label: 'Truck', id: 'truck', diagram: INSIDE },
    { op: 'connect', from: 'ramp', to: 'truck', id: CRANE, diagram: INSIDE },
    ...Array.from({ length: pipes }, (_, at) => [
      { op: 'addShape', label: `Tank ${at + 1}`, id: `tank${at + 1}` },
      { op: 'connect', from: 'boiler', to: `tank${at + 1}`, id: pipe(at + 1) },
    ]).flat(),
  ]).doc
}

export const GOOD_BEND = 77.777
export const STEAM = 'steam'
export const CRANE = 'crane'
const INSIDE = 'Inside the bay'

/** The id of the plain pipe of this number, from 1. */
export const pipe = (number: number): string => `pipe${number}`

export const CANNERY = cannery()

const bandWhere = (bent: boolean): string => Object.values(CANNERY.edges).find((edge) => edge.sankey !== undefined && (edge.bow !== undefined) === bent)?.id as string

/** The band whose good bend stays, and the band that says none. */
export const BENT = bandWhere(true)
export const STRAIGHT = bandWhere(false)

type Written = Record<string, unknown>

/** The file of a drawing as JSON reads it: what a hand reaches to write a word into it. */
export interface WrittenDrawing extends Written {
  nodes: Record<string, Written>
  edges: Record<string, Written>
  diagrams: Record<string, { edges: Record<string, Written> }>
}

/** The text of a drawing's file after a hand wrote into it, as a hand or another program would write it. */
export function fileWith(lay: (file: WrittenDrawing) => void, doc: ArchDocument = CANNERY): string {
  const file = JSON.parse(serializeDocument(doc)) as WrittenDrawing
  lay(file)
  return JSON.stringify(file, null, 2)
}

/** The cannery's file with this bend written on one connector of its main diagram. */
export const fileWithBend = (connector: string, bend: unknown): string => fileWith((file) => (file.edges[connector].bow = bend))

/** The connectors of a file by their ids, and the connectors of its one diagram inside a shape. */
export const edgesIn = (text: string): WrittenDrawing['edges'] => (JSON.parse(text) as WrittenDrawing).edges
export const innerEdgesIn = (text: string): WrittenDrawing['edges'] => Object.values((JSON.parse(text) as WrittenDrawing).diagrams)[0].edges

/** A bend that the reader of a file leaves out, each on the connector that says it: three on a band, one on a connector that is no band. */
export const LEFT_OUT: [name: string, connector: string, bend: unknown][] = [
  ['a bend of 50000 on a band', STRAIGHT, 50000],
  ['the largest number on a band', STRAIGHT, Number.MAX_VALUE],
  ['a text as the bend of a band', STRAIGHT, 'far'],
  ['a bend of 12 on a connector that is no band', STEAM, 12],
]

/** The cannery with a sign beside it: a shape that carries art of its own. */
const SIGNED = applyOps(CANNERY, [{ op: 'addShape', label: 'Sign', id: 'sign', artSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z" fill="#3d6dff"/></svg>' }]).doc

/** The art of the sign, in the form in which the app writes art. */
export const OWN_ART = SIGNED.nodes.sign.artSvg as string

/** The file of the cannery with its sign, with a bend that only the file says on `STEAM` and what else a hand wrote into it. */
export const fileWithBendAnd = (lay: (file: WrittenDrawing) => void): string =>
  fileWith((file) => {
    file.edges[STEAM].bow = 12
    lay(file)
  }, SIGNED)

const artOfSign = (art: string) => (file: WrittenDrawing): unknown => (file.nodes.sign.artSvg = art)
const idOfBoiler = (id: unknown) => (file: WrittenDrawing): unknown => (file.nodes.boiler.id = id)

/**
 * What a hand may write into the file that its reading neither counts as a repair nor keeps to the letter: a
 * write of the drawing as it was read would not say it again.
 */
export const SAID_PAST_THE_READING: [name: string, lay: (file: WrittenDrawing) => void][] = [
  ['an XML first line before the own art of a shape', artOfSign(`<?xml version="1.0" encoding="UTF-8"?>${OWN_ART}`)],
  ['a comment of a hand in the own art of a shape', artOfSign(OWN_ART.replace('>', '><!-- drawn by a hand -->'))],
  ['an id on the root of the own art of a shape', artOfSign(OWN_ART.replace('<svg', '<svg id="mine"'))],
  ['a data word on the root of the own art of a shape', artOfSign(OWN_ART.replace('<svg', '<svg data-author="a hand"'))],
  ['a gradient that nothing uses in the own art of a shape', artOfSign(OWN_ART.replace('>', '><defs><linearGradient id="spare"><stop offset="0" stop-color="#ffffff"/></linearGradient></defs>'))],
  ['spaces at the ends of the state of a shape', (file) => (file.nodes.boiler.state = ' planned ')],
  ['an inner id that is a list', idOfBoiler([1, 2])],
  ['an inner id that is a record', idOfBoiler({ is: 'boiler' })],
  ['an inner id that is true', idOfBoiler(true)],
  ['an inner id that is false', idOfBoiler(false)],
  ['an inner id that is null', idOfBoiler(null)],
  ['a known key of a shape that says null', (file) => (file.nodes.boiler.locked = null)],
  ['a known key of a connector that says null', (file) => (file.edges[STEAM].waypoints = null)],
]

/** `updateConnector` that takes the bend off a connector, as an agent sends it. */
export const bendOff = (connector: string): { op: string; connector: string; bow: null } => ({ op: 'updateConnector', connector, bow: null })
