import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { NewNodeInput } from '../model/defaults'
import { diagramAsDocument, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, NodeItem } from '../model/types'
import { loadSample } from '../samples'
import type { RoutedEdge } from './routeTypes'
import { exactRoutes } from './routing'

/**
 * A shape that lines pass (`linesPass` of src/model/crossed.ts) stands in no line's way: a flow across a Trust
 * boundary line is the route it would be with no line there. And every route of every example is as it was
 * before the router asked that rule: the lines of the last row were written on the router as it was then.
 */

type Between = Omit<NewNodeInput, 'layerId'>

/** A boundary line as the pack lays it: tall and thin, here by its id alone. */
const LINE: Between = { concept: 'threat-trust-line', kind: 'box', size: { width: 40, depth: 260 } }

/** The shape as it is made, of the kind that is said: the rule reads what the shape says it is, whatever pack brings that kind. */
function made(id: string, spec: Between, layerId: string): NodeItem {
  const node = createNode({ id, ...spec, layerId })
  return spec.concept ? { ...node, concept: spec.concept } : node
}

/** Two shapes with two flows between them, one each way, and what stands between the two. */
function flows(to: { x: number; z: number }, between: Between[]): ArchDocument {
  const doc = createDocument('Flows')
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId })
  doc.nodes.b = createNode({ id: 'b', ...to, layerId })
  between.forEach((spec, at) => {
    doc.nodes[`between${at}`] = made(`between${at}`, { x: to.x / 2, z: to.z / 2, ...spec }, layerId)
  })
  doc.edges.request = createEdge({ id: 'request', source: 'a', target: 'b', label: 'request' })
  doc.edges.answer = createEdge({ id: 'answer', source: 'b', target: 'a', label: 'answer' })
  return doc
}

/** What is drawn of each route: its corners, its path, the place of its words and the sides it took. */
function drawn(doc: ArchDocument) {
  return [...exactRoutes(doc).values()].map(({ id, points, samples, labelAt, length }: RoutedEdge) => ({ id, points, samples, labelAt, length }))
}

describe('a flow across a Trust boundary line', () => {
  it('is the route it would be with no line there', () => {
    expect(drawn(flows({ x: 480, z: 0 }, [LINE]))).toEqual(drawn(flows({ x: 480, z: 0 }, [])))
  })

  it('is the same across a line that a quarter turn laid across', () => {
    const across = flows({ x: 0, z: 480 }, [{ ...LINE, rotation: 90 }])
    expect(drawn(across)).toEqual(drawn(flows({ x: 0, z: 480 }, [])))
  })

  it('is the same across two lines, and where the two shapes do not stand level', () => {
    const lines: Between[] = [{ ...LINE, x: 160, z: 0 }, { ...LINE, x: 320, z: 0 }]
    expect(drawn(flows({ x: 480, z: 90 }, lines))).toEqual(drawn(flows({ x: 480, z: 90 }, [])))
  })

  it('still goes round any other shape of that size in that place', () => {
    const box: Between = { kind: 'box', size: LINE.size }
    expect(drawn(flows({ x: 480, z: 0 }, [box]))).not.toEqual(drawn(flows({ x: 480, z: 0 }, [])))
  })
})

/** The examples that this row walks: those the file was written from. An example that is added later is held by its own rows. */
const WALKED = (
  'agent-platform-2027 ticket-to-pull-request review-bottleneck emails-filtered alarm-at-night agentcore-on-aws ticket-in-three-phases ' +
  'built-the-old-way built-the-fast-lane workflow-3d dev-workflow factory-pack ai-software-factory abstract-one-station abstract-factory ' +
  'open-factory-ticket-line open-factory-page-line whiteboard-workflow layered-system bike-share-at-night event-pipeline when-an-event-fails ' +
  'recordings-to-tables release-in-steps threats-and-fixes threats-in-layers c4-three-levels c4-deployment c4-in-layers ' +
  'one-server-to-two-regions stations-on-the-network five-loops inner-loop failed-run review-by-risk from-production line-to-finish tiny ' +
  'kitchen art-test loops loops-nested loops-play loops-two-flows loops-through'
).split(' ')

/** The routes of one drawing as a count and sixteen letters that change with any corner, any point of a path and any place of a text. */
function routesSaid(doc: ArchDocument): string {
  const routes = drawn(doc)
  return `${routes.length} ${createHash('sha256').update(JSON.stringify(routes)).digest('hex').slice(0, 16)}`
}

/** One line for an example and one for each diagram inside it. */
async function linesOf(id: string): Promise<string[]> {
  const doc = loadSample(id) as ArchDocument
  const inner = Object.keys(subDiagramsOf(doc)).map((diagram) => [diagram, diagramAsDocument(doc, diagram) as ArchDocument] as const)
  for (const one of [doc, ...inner.map(([, inside]) => inside)]) await officialArtReady(one)
  return [`${id} ${routesSaid(doc)}`, ...inner.map(([diagram, inside]) => `${id}/inside/${diagram} ${routesSaid(inside)}`)]
}

describe('every route of every example', () => {
  it('is as it was: a change that is meant to move one writes the lines anew (vitest run -u on this file)', async () => {
    const lines = (await Promise.all(WALKED.map(linesOf))).flat()
    expect(`\n${lines.join('\n')}\n`).toMatchInlineSnapshot(`
      "
      agent-platform-2027 56 7eae81ac2b6894b9
      ticket-to-pull-request 16 cf0274e7b633b171
      review-bottleneck 19 289e1cf2ab46683a
      emails-filtered 11 c1672f12c83ebdf9
      alarm-at-night 13 8a42b82a522578c3
      agentcore-on-aws 4 b27c69d34e9e1447
      ticket-in-three-phases 8 57ddad007a5d92bf
      ticket-in-three-phases/inside/g_reviewer_agent 2 c370d7c1d09025b1
      built-the-old-way 15 637559ee2015873f
      built-the-old-way/inside/g_seat_pipeline 9 3c074068cb0969ff
      built-the-old-way/inside/g_long_check_inside 6 fe3f5544fb9c6d5b
      built-the-fast-lane 17 f05abeea76a46aac
      built-the-fast-lane/inside/g_workflow_script 8 508b994790aa25b2
      built-the-fast-lane/inside/g_short_check_inside 11 25215064a9238cc5
      workflow-3d 28 9fa8a6be7e6ee55f
      workflow-3d/inside/g_inside_agent 19 882153594add4d4c
      workflow-3d/inside/g_inside_ci 10 fe2e2bef9d15f8d5
      workflow-3d/inside/g_inside_pipeline 12 a3c49a11e4698215
      dev-workflow 28 e324c937b06614f7
      dev-workflow/inside/g_inside_agent 19 882153594add4d4c
      dev-workflow/inside/g_inside_ci 10 fe2e2bef9d15f8d5
      dev-workflow/inside/g_inside_pipeline 12 a3c49a11e4698215
      factory-pack 0 4f53cda18c2baa0c
      ai-software-factory 51 f31a992ee4093369
      ai-software-factory/inside/g_inside_agent 19 c147e8723cdded46
      ai-software-factory/inside/g_inside_ci 10 fe2e2bef9d15f8d5
      ai-software-factory/inside/g_inside_pipeline 12 a318b1c8e9ac8846
      abstract-one-station 11 644ae873c85f318a
      abstract-factory 51 517edf12c9edb311
      open-factory-ticket-line 17 6bf9103446f6bdf4
      open-factory-page-line 22 438f8427afd9ae8b
      whiteboard-workflow 28 4bbf1a7d4b68bbed
      whiteboard-workflow/inside/g_inside_agent 19 2a2da0b85224c3a7
      whiteboard-workflow/inside/g_inside_ci 10 c8572ffcdd6a7251
      whiteboard-workflow/inside/g_inside_pipeline 12 1df59e721d13d304
      layered-system 15 82fdbc1127fd6073
      bike-share-at-night 9 f2cfebd0f506b03a
      event-pipeline 9 47a6e0f7d3ffbf71
      when-an-event-fails 15 a27cd41d1d959922
      recordings-to-tables 18 273878242a2dc7ce
      release-in-steps 18 b3f2c160bae22813
      threats-and-fixes 13 0a8d9ba94a1dba5f
      threats-in-layers 13 9f9f0be28f3d7b22
      c4-three-levels 4 9e7d4ce9742e18bb
      c4-three-levels/inside/g_containers 8 d5941751915d7ee7
      c4-three-levels/inside/g_components 4 b51141efc42b9af5
      c4-three-levels/inside/g_c_gateway 3 1267323bb05c0975
      c4-three-levels/inside/g_c_payments 3 896fa9ea9b32ceaf
      c4-three-levels/inside/g_m_dock_events 6 f9deff5ed65db903
      c4-three-levels/inside/g_t_database 5 299bd0378210fa5d
      c4-three-levels/inside/g_c_riders_app 4 16f7485a64132065
      c4-three-levels/inside/g_c_workshop_page 4 0a619165ccc51c6f
      c4-three-levels/inside/g_c_dock 4 8190ec3122801b4f
      c4-three-levels/inside/g_p_rider 5 a1d2553f8d013c52
      c4-three-levels/inside/g_p_mechanic 4 471b0cc0916a7e80
      c4-three-levels/inside/g_x_payments 4 c5613599b5203126
      c4-three-levels/inside/g_x_maps 3 765e7eb7577b79a0
      c4-deployment 9 9bebbb7062ae25c0
      c4-deployment/inside/g_components 4 b51141efc42b9af5
      c4-deployment/inside/g_c_gateway 3 1267323bb05c0975
      c4-deployment/inside/g_c_payments 3 896fa9ea9b32ceaf
      c4-deployment/inside/g_m_dock_events 6 f9deff5ed65db903
      c4-deployment/inside/g_t_database 5 299bd0378210fa5d
      c4-deployment/inside/g_c_riders_app 4 16f7485a64132065
      c4-deployment/inside/g_c_workshop_page 4 0a619165ccc51c6f
      c4-deployment/inside/g_c_dock 4 8190ec3122801b4f
      c4-deployment/inside/g_n_phone 2 bc5a93667114d950
      c4-deployment/inside/g_n_laptop 2 f2f0ff1ed6a7d435
      c4-deployment/inside/g_n_street 4 d0bf12cc51b90fa9
      c4-deployment/inside/g_n_balancer 3 82d7a8ec0eef9fa0
      c4-deployment/inside/g_n_region 4 142cd06a5ba34863
      c4-deployment/inside/g_n_cluster 4 ca45a7320b4ee8d1
      c4-deployment/inside/g_n_database_server 2 4f50aed2defdda81
      c4-deployment/inside/g_n_payments_server 2 d2aa037f060d1a6f
      c4-in-layers 24 2fd62dd86bf40d17
      c4-in-layers/inside/g_components 4 b51141efc42b9af5
      c4-in-layers/inside/g_c_gateway 3 1267323bb05c0975
      c4-in-layers/inside/g_c_payments 3 896fa9ea9b32ceaf
      c4-in-layers/inside/g_m_dock_events 6 f9deff5ed65db903
      c4-in-layers/inside/g_t_database 5 299bd0378210fa5d
      c4-in-layers/inside/g_c_riders_app 4 16f7485a64132065
      c4-in-layers/inside/g_c_workshop_page 4 0a619165ccc51c6f
      c4-in-layers/inside/g_c_dock 4 8190ec3122801b4f
      c4-in-layers/inside/g_p_rider 5 a1d2553f8d013c52
      c4-in-layers/inside/g_p_mechanic 4 471b0cc0916a7e80
      c4-in-layers/inside/g_x_payments 4 c5613599b5203126
      c4-in-layers/inside/g_x_maps 3 765e7eb7577b79a0
      c4-in-layers/inside/g_n_phone 2 bc5a93667114d950
      c4-in-layers/inside/g_n_laptop 2 f2f0ff1ed6a7d435
      c4-in-layers/inside/g_n_street 4 d0bf12cc51b90fa9
      c4-in-layers/inside/g_n_balancer 3 82d7a8ec0eef9fa0
      c4-in-layers/inside/g_n_region 4 142cd06a5ba34863
      c4-in-layers/inside/g_n_cluster 4 ca45a7320b4ee8d1
      c4-in-layers/inside/g_n_database_server 2 4f50aed2defdda81
      c4-in-layers/inside/g_n_payments_server 2 d2aa037f060d1a6f
      one-server-to-two-regions 14 2fb1d27c08065d27
      stations-on-the-network 17 9d4a93280119bc7e
      five-loops 7 0e7a670a14807ea8
      inner-loop 3 1f0bb962323049e8
      failed-run 5 295bd78d30b37930
      review-by-risk 4 6e6c1677fc868137
      from-production 4 0efbbee8705665ef
      line-to-finish 10 95a9bc2bc7daa711
      tiny 2 aa511b0ad0bfc0d1
      kitchen 13 aa50e3b1b64eebb5
      art-test 7 744f63f04bc8de92
      art-test/inside/g_inside_robot 2 9623e15a08164a7d
      loops 0 4f53cda18c2baa0c
      loops-nested 0 4f53cda18c2baa0c
      loops-play 5 15746c12758c59f1
      loops-two-flows 4 7a1260cd94b30cbb
      loops-through 2 b2651196d5ceedda
      "
    `)
  }, 120_000)
})
