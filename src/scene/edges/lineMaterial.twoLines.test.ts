import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { patchFragmentShader, patchTwoLines, patchVertexShader, setPiecesAfter, setRoundDots, setTwoLines, tuneLineMaterial } from './lineMaterial'
import type { EdgeLineMaterial } from './lineMaterial'

/** The fat-line material of the installed library, as lineMaterial.test.ts loads it. */
async function stockMaterial(): Promise<EdgeLineMaterial> {
  const fromDrei = createRequire(createRequire(import.meta.url).resolve('@react-three/drei'))
  const library = path.dirname(fromDrei.resolve('three-stdlib'))
  const module = (await import(/* @vite-ignore */ pathToFileURL(path.join(library, 'lines', 'LineMaterial.js')).href)) as {
    LineMaterial: new () => EdgeLineMaterial
  }
  return new module.LineMaterial()
}

type Shaders = { vertexShader: string; fragmentShader: string }
type Compile = (shader: Shaders, renderer: unknown) => void

/** What a material is handed when it is compiled: the library's two shaders through the house's compile step. */
function compiled(material: EdgeLineMaterial): Shaders {
  const shader = { vertexShader: material.vertexShader, fragmentShader: material.fragmentShader }
  ;(material.onBeforeCompile as unknown as Compile).call(material, shader, null)
  return shader
}

async function corrected(): Promise<Shaders> {
  const material = await stockMaterial()
  return { vertexShader: patchVertexShader(material.vertexShader), fragmentShader: patchFragmentShader(material.fragmentShader) }
}

describe('a line whose middle is left out (correction 8)', () => {
  it('is laid only where the define stands: every other line is handed the shader, the defines and the uniforms it has without this correction', async () => {
    const material = await stockMaterial()
    tuneLineMaterial(material)
    const defines = { ...material.defines }
    const uniforms = Object.keys(material.uniforms)
    const one = compiled(material)
    expect(one.vertexShader).toBe(patchVertexShader(material.vertexShader))
    expect(one.fragmentShader).toBe(patchFragmentShader(material.fragmentShader))
    expect(one.vertexShader + one.fragmentShader).not.toMatch(/EDGE_TWO|edgeTwo|edgeAfter/)
    expect(uniforms).not.toContain('edgeTwo')

    setTwoLines(material, 0.4)
    expect(material.defines).toEqual({ ...defines, EDGE_TWO: '' })
    expect(material.uniforms.edgeTwo.value).toBe(0.4)
    const two = compiled(material)
    expect(two.fragmentShader).toContain('uniform float edgeTwo;')
    expect(two.vertexShader).not.toBe(one.vertexShader)

    // One line again: the very text, the defines and the uniforms it had.
    setTwoLines(material, null)
    expect(compiled(material)).toEqual(one)
    expect(material.defines).toEqual(defines)
    expect(Object.keys(material.uniforms)).toEqual(uniforms)
  })

  it('applies to the shader of the installed library', async () => {
    const base = await corrected()
    const two = patchTwoLines(base)
    // Each piece is told where the piece before it began and where the piece after it ends.
    for (const name of ['edgeBefore', 'edgeAfter']) {
      expect(two.vertexShader).toContain(`attribute vec3 ${name};`)
    }
    expect(two.vertexShader).toContain('vEdgeBefore = ( modelViewMatrix * vec4( edgeBefore, 1.0 ) ).xyz;')
    expect(two.vertexShader).toContain('vEdgeAfter = ( modelViewMatrix * vec4( edgeAfter, 1.0 ) ).xyz;')
    expect(two.vertexShader.indexOf('attribute vec3 edgeAfter;')).toBeLessThan(two.vertexShader.indexOf('void main()'))
    expect(two.vertexShader.indexOf('void main()')).toBeLessThan(two.vertexShader.indexOf('vEdgeAfter = '))
    // A dashed piece reaches past its ends whatever its joints: what lies there is shared out below.
    expect(two.vertexShader).toContain('#define EDGE_JOIN ( 0.5 * linewidth )')
    for (const source of [two.vertexShader, two.fragmentShader]) expect(source.match(/#if/g)!.length).toBe(source.match(/#endif/g)!.length)
    // The question of whose a fragment is stands before main(), and is asked where the alpha is final.
    const { fragmentShader } = two
    expect(fragmentShader.indexOf('bool edgeTwoOurs(')).toBeLessThan(fragmentShader.indexOf('void main()'))
    expect(fragmentShader.indexOf('edgeTwoOurs( edgeOwn')).toBeGreaterThan(fragmentShader.indexOf('void main()'))
    expect(fragmentShader.indexOf('edgeTwoOurs( edgeOwn')).toBeLessThan(fragmentShader.indexOf('vec4 diffuseColor'))
    // Everything it does is under the gap: at nought the line is the line it was.
    expect(fragmentShader).toMatch(/if \( edgeTwo > 0\.0 \) \{/)
  })

  it('keeps the gap open round a bend: a piece gives up what lies past its end, keeps of what lies behind its start the wedge alone, and draws in its own stretch only where no neighbour is nearer', async () => {
    const { fragmentShader } = patchTwoLines(await corrected())
    const ours = fragmentShader.slice(fragmentShader.indexOf('bool edgeTwoOurs('), fragmentShader.indexOf('void main()'))
    // Past its own end: the next piece's, or nobody's at the end of the line (the two lines end open).
    expect(ours).toMatch(/if \( own\.y >= 1\.0 \) return false;/)
    // Behind its start: only what the piece before gave up, which is the outer side of the bend.
    expect(ours).toMatch(/if \( own\.y <= 0\.0 \) return before\.y > 1\.0 - 1e-4;/)
    // In its own stretch: not where the piece before or the piece after passes nearer, so no line crosses their gap.
    expect(ours).toMatch(/return before\.x >= own\.x - tie && edgeOff\( worldEnd, vEdgeAfter, eye, sight \)\.x >= own\.x - tie;/)
    // A piece seen end-on is far from every fragment: it never divides by nought, and takes nothing from the piece beside it.
    expect(fragmentShader).toMatch(/if \( abs\( dot\( along, look \) \) > 0\.999999 \) return vec2\( 1e9, 0\.5 \);/)
    // The round end of a piece is nobody's: square joints, which would take the wedge too, leave a pair alone.
    expect(fragmentShader).toMatch(/edgeSquare > 0\.5 && \( edgeTwo <= 0\.0 && \( params\.x <= 0\.0 \|\| params\.x >= 1\.0 \) \)/)
    // Both edges of each line are soft by the size of a pixel, not by a derivative, which is wrong where two pieces meet.
    expect(fragmentShader).toMatch(/edgeIn = clamp\( 0\.5 \+ \( 0\.5 \* linewidth - edgeOwn\.x \) \/ edgePx, 0\.0, 1\.0 \) \* clamp\( 0\.5 \+ \( edgeOwn\.x - 0\.5 \* edgeTwo \* linewidth \) \/ edgePx, 0\.0, 1\.0 \);/)
  })

  it('is left out of both shaders when the library no longer words one of its places as we know it', async () => {
    const base = await corrected()
    for (const changed of [
      { ...base, fragmentShader: base.fragmentShader.replace(/vec2 params = closestLineToLine\(/, 'vec2 params = nearestOnLine(') },
      { ...base, fragmentShader: base.fragmentShader.replace(/vec4 diffuseColor = /, 'vec4 colour = ') },
      { ...base, vertexShader: base.vertexShader.replace(/float aspect = /, 'float ratio = ') },
    ]) {
      expect(changed).not.toEqual(base)
      expect(patchTwoLines(changed)).toEqual(changed)
    }
  })

  it('is switched by a define, compiling again only when a line becomes two or one, with its gap in a uniform that is a share of the width', async () => {
    const material = await stockMaterial()
    tuneLineMaterial(material)
    const version = () => material.version
    const before = version()
    setTwoLines(material, 0.4)
    const made = version()
    expect(made).toBeGreaterThan(before)
    for (const gap of [0.1, 0.44, 0]) {
      setTwoLines(material, gap)
      expect(material.uniforms.edgeTwo.value).toBe(gap)
    }
    expect(version()).toBe(made)
    // Never a gap that is not a share of the pair.
    for (const [given, held] of [[Number.NaN, 0], [-1, 0], [2, 1]]) {
      setTwoLines(material, given)
      expect(material.uniforms.edgeTwo.value).toBe(held)
    }
    setTwoLines(material, null)
    expect(version()).toBeGreaterThan(made)
    // A dotted line keeps its define where it stood.
    setRoundDots(material, true)
    setTwoLines(material, 0.4)
    setTwoLines(material, null)
    expect(Object.keys(material.defines).at(-1)).toBe('EDGE_ROUND_DOTS')
  })

  it('tells each piece where the piece after it ends, and a piece that ends where none begins the point past its own end', () => {
    const geometry = new BufferGeometry()
    // Two pieces joined at (10, 0, 0), a gap (the plate of a text), then a third.
    setPiecesAfter(geometry, [
      [0, 0, 0], [10, 0, 0],
      [10, 0, 0], [10, 0, 8],
      [10, 0, 20], [10, 0, 30],
    ])
    const after = geometry.getAttribute('edgeAfter')
    expect(after.itemSize).toBe(3)
    expect((after as { isInstancedBufferAttribute?: boolean }).isInstancedBufferAttribute).toBe(true)
    expect(Array.from(after.array)).toEqual([10, 0, 8, 10, 0, 16, 10, 0, 40])
  })
})
