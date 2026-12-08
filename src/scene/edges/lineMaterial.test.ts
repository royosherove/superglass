import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import {
  patchFragmentShader,
  patchRamp,
  patchVertexShader,
  setPiecesBefore,
  setPixelSize,
  setRamp,
  setRoundDots,
  setSquareJoints,
  tuneLineMaterial,
} from './lineMaterial'
import type { EdgeLineMaterial } from './lineMaterial'

/**
 * The fat-line material drei's <Line> uses, loaded from the copy of the library that drei itself resolves.
 * These tests fail when a new version of the library words its shader differently, which is exactly when the
 * corrections in lineMaterial.ts need another look.
 */
async function stockMaterial(): Promise<EdgeLineMaterial> {
  const fromDrei = createRequire(createRequire(import.meta.url).resolve('@react-three/drei'))
  const library = path.dirname(fromDrei.resolve('three-stdlib'))
  const module = (await import(/* @vite-ignore */ pathToFileURL(path.join(library, 'lines', 'LineMaterial.js')).href)) as {
    LineMaterial: new () => EdgeLineMaterial
  }
  return new module.LineMaterial()
}

describe('the corrections to the fat-line shader', () => {
  it('apply to the shader of the installed library', async () => {
    const material = await stockMaterial()
    const vertex = patchVertexShader(material.vertexShader)
    expect(vertex).not.toBe(material.vertexShader)
    expect(vertex).toContain('vec3 edgeSide(')
    expect(vertex).toContain('edgeSide( start.xyz, worldDir, perspective )')
    expect(vertex).toContain('edgeSide( end.xyz, worldDir, perspective )')
    expect(vertex).not.toMatch(/cross\(\s*start\.xyz/)
    // The ribbon takes the depth of the level plane it lies in, using what main() already has to hand.
    expect(vertex).toContain('float edgeDepth(')
    expect(vertex).toMatch(/clip\.z = edgeDepth\( worldPos\.xyz, .*clipPose\.z, 4\.0 \* linewidth, perspective \) \* clip\.w;/)
    expect(vertex).not.toMatch(/clip\.z\s*=\s*clipPose\.z\s*\*\s*clip\.w/)
    for (const name of ['worldPos', 'clipPose', 'projectionMatrix']) expect(material.vertexShader).toContain(name)
    // Dashed pieces overlap at their joints, and the dash pattern reaches as far as the piece does.
    expect(vertex).toContain('#define EDGE_JOIN ( 0.5 * linewidth * ( 1.0 - edgeSquare ) )')
    expect(vertex.indexOf('uniform float edgeSquare;')).toBeLessThan(vertex.indexOf('#define EDGE_JOIN'))
    expect(vertex).toContain('instanceDistanceStart - EDGE_JOIN')
    expect(vertex).toContain('instanceDistanceEnd + EDGE_JOIN')
    expect(vertex).toMatch(/#else\s*start\.xyz -= worldDir \* EDGE_JOIN;\s*end\.xyz \+= worldDir \* EDGE_JOIN;\s*#endif/)
    // Conditionals still pair up.
    expect(vertex.match(/#if/g)!.length).toBe(vertex.match(/#endif/g)!.length)
    // The helper is declared before main() and uses a variable main() already has.
    expect(vertex.indexOf('vec3 edgeSide(')).toBeLessThan(vertex.indexOf('void main()'))
    expect(material.vertexShader).toMatch(/bool perspective\s*=/)

    const fragment = patchFragmentShader(material.fragmentShader)
    expect(fragment).not.toBe(material.fragmentShader)
    expect(fragment).toContain('EDGE_ROUND_DOTS')
    expect(fragment.indexOf('float alpha = opacity;')).toBeLessThan(fragment.indexOf('edgeRim'))
    expect(fragment.indexOf('uniform float edgePixel;')).toBeLessThan(fragment.indexOf('void main()'))
    expect(fragment.match(/#if/g)!.length).toBe(fragment.match(/#endif/g)!.length)
    // What the dots are computed from must exist in the stock shader.
    for (const name of ['vLineDistance', 'dashOffset', 'dashSize', 'gapSize', 'linewidth', 'vUv']) {
      expect(material.fragmentShader).toContain(name)
    }
    // Square joints: decided once the alpha is final, from the nearest point of the piece the stock shader
    // has worked out (clamped to the piece, so exactly 0 or 1 beyond its ends).
    expect(fragment.indexOf('uniform float edgeSquare;')).toBeLessThan(fragment.indexOf('void main()'))
    const square = fragment.indexOf('edgeSquare > 0.5 && ( params.x <= 0.0 || params.x >= 1.0 )')
    expect(square).toBeGreaterThan(fragment.indexOf('vec2 params = closestLineToLine('))
    expect(square).toBeGreaterThan(fragment.indexOf('alpha = 1.0 - smoothstep( 0.5 - dnorm, 0.5 + dnorm, norm );'))
    expect(square).toBeLessThan(fragment.indexOf('vec4 diffuseColor = vec4( diffuse, alpha );'))
    expect(material.fragmentShader).toMatch(/mua = clamp\( mua, 0\.0, 1\.0 \);/)
  })

  it('keep round dots when the wording square joints rely on has changed', async () => {
    const material = await stockMaterial()
    const reworded = material.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, alpha );', 'vec4 diffuseColor = vec4( diffuse, alpha * 1.0 );')
    expect(reworded).not.toBe(material.fragmentShader)
    const fragment = patchFragmentShader(reworded)
    expect(fragment).toContain('edgeRim')
    expect(fragment).not.toContain('params.x <= 0.0')
    expect(fragment.match(/#if/g)!.length).toBe(fragment.match(/#endif/g)!.length)
  })

  it('keep the corrections that still fit when one of them no longer does', async () => {
    const material = await stockMaterial()
    // A library version that words the depth line differently: that one correction is dropped, the rest stay.
    const reworded = material.vertexShader.replace('clip.z = clipPose.z * clip.w;', 'clip.z = clipPose.z * clip.w * 1.0;')
    expect(reworded).not.toBe(material.vertexShader)
    const vertex = patchVertexShader(reworded)
    expect(vertex).toContain('edgeSide( start.xyz, worldDir, perspective )')
    expect(vertex).toContain('instanceDistanceStart - EDGE_JOIN')
    expect(vertex).toContain('clip.z = clipPose.z * clip.w * 1.0;')
  })

  it('leave a shader they do not recognise untouched', () => {
    const other = 'void main() { gl_Position = vec4( 0.0 ); }'
    expect(patchVertexShader(other)).toBe(other)
    expect(patchFragmentShader(other)).toBe(other)
  })

  it('are installed once per material and keep the library\'s own compile step', async () => {
    const material = await stockMaterial()
    const calls: string[] = []
    material.onBeforeCompile = () => {
      calls.push('library')
    }
    const before = material.version
    tuneLineMaterial(material)
    tuneLineMaterial(material)
    expect(material.version).toBe(before + 1)

    const shader = { vertexShader: material.vertexShader, fragmentShader: material.fragmentShader }
    type Compile = (shader: { vertexShader: string; fragmentShader: string }, renderer: unknown) => void
    ;(material.onBeforeCompile as unknown as Compile).call(material, shader, null)
    expect(calls).toEqual(['library'])
    expect(shader.vertexShader).toContain('edgeSide(')
    expect(shader.fragmentShader).toContain('edgeRim')
    // The size of a pixel is a uniform of ours, there before the first compile.
    expect(material.uniforms.edgePixel).toEqual({ value: 1 })
    // Joints overlap, as a solid line wants, until a line is drawn see-through.
    expect(material.uniforms.edgeSquare).toEqual({ value: 0 })
    setSquareJoints(material, true)
    expect(material.uniforms.edgeSquare.value).toBe(1)
    setSquareJoints(material, false)
    expect(material.uniforms.edgeSquare.value).toBe(0)
    expect(material.version).toBe(before + 1)
    setPixelSize(material, 0.25)
    expect(material.uniforms.edgePixel.value).toBe(0.25)
    expect(material.customProgramCacheKey()).not.toBe((await stockMaterial()).customProgramCacheKey())
  })

  it('switch round dots on and off, recompiling only when that changes', async () => {
    const material = await stockMaterial()
    const start = material.version
    setRoundDots(material, false)
    expect(material.version).toBe(start)
    setRoundDots(material, true)
    expect('EDGE_ROUND_DOTS' in material.defines).toBe(true)
    expect(material.version).toBe(start + 1)
    setRoundDots(material, true)
    expect(material.version).toBe(start + 1)
    setRoundDots(material, false)
    expect('EDGE_ROUND_DOTS' in material.defines).toBe(false)
  })
})

describe('the fade along a line (correction 7)', () => {
  type Compile = (shader: { vertexShader: string; fragmentShader: string }, renderer: unknown) => void

  /** What a material is handed when it is compiled: the library's two shaders through the house's compile step. */
  function compiled(material: EdgeLineMaterial): { vertexShader: string; fragmentShader: string } {
    const shader = { vertexShader: material.vertexShader, fragmentShader: material.fragmentShader }
    ;(material.onBeforeCompile as unknown as Compile).call(material, shader, null)
    return shader
  }

  const RAMP = { full: 28, foot: 101, gone: 280, atFoot: 0.45 }

  it('is laid only where the define stands: a line with no ramp is handed the shader it is handed without this correction', async () => {
    const material = await stockMaterial()
    tuneLineMaterial(material)
    const whole = compiled(material)
    expect(whole.vertexShader).toBe(patchVertexShader(material.vertexShader))
    expect(whole.fragmentShader).toBe(patchFragmentShader(material.fragmentShader))
    expect(whole.vertexShader + whole.fragmentShader).not.toMatch(/EDGE_RAMP|edgeRamp/)

    setRamp(material, RAMP)
    const ramped = compiled(material)
    expect(ramped.fragmentShader).toContain('edgeRamp')
    expect(ramped.vertexShader).not.toBe(whole.vertexShader)

    // And when the ramp goes it is the very text again.
    setRamp(material, null)
    expect(compiled(material)).toEqual(whole)
  })

  it('applies to the shader of the installed library', async () => {
    const material = await stockMaterial()
    const before = { vertexShader: patchVertexShader(material.vertexShader), fragmentShader: patchFragmentShader(material.fragmentShader) }
    const { vertexShader, fragmentShader } = patchRamp(before)

    // The distance along the line is passed on for a line without dashes too, before anything else is worked out.
    expect(material.vertexShader).toMatch(/#ifdef USE_DASH\s*uniform float dashScale;\s*attribute float instanceDistanceStart;\s*attribute float instanceDistanceEnd;\s*varying float vLineDistance;\s*#endif/)
    expect(vertexShader).toMatch(/#ifndef USE_DASH\s*attribute float instanceDistanceStart;\s*attribute float instanceDistanceEnd;\s*varying float vLineDistance;\s*#endif\s*attribute vec3 edgeBefore;/)
    const passedOn = vertexShader.indexOf('vLineDistance = ( position.y < 0.5 ) ? instanceDistanceStart : instanceDistanceEnd;')
    expect(passedOn).toBeGreaterThan(vertexShader.indexOf('void main()'))
    expect(passedOn).toBeLessThan(vertexShader.indexOf('float aspect = resolution.x / resolution.y;'))
    expect(vertexShader.match(/#if/g)!.length).toBe(vertexShader.match(/#endif/g)!.length)
    // The fragment shader reads the distance whether or not the line is dashed.
    expect(material.fragmentShader).toMatch(/#endif\s*varying float vLineDistance;/)

    // The alpha is multiplied by the ramp once it is final: after the soft edge and the square joints.
    expect(fragmentShader.indexOf('uniform vec4 edgeRamp;')).toBeLessThan(fragmentShader.indexOf('void main()'))
    const ramp = fragmentShader.indexOf('alpha *= mix( 1.0, edgeRamp.w, edgeToFoot ) * ( 1.0 - edgeToGone );')
    const joints = fragmentShader.indexOf('edgeSquare > 0.5 && edgeNotOurs()')
    expect(joints).toBeGreaterThan(-1)
    expect(ramp).toBeGreaterThan(joints)
    expect(ramp).toBeLessThan(fragmentShader.indexOf('vec4 diffuseColor = vec4( diffuse, alpha );'))
    // Two clamped divisions: no `smoothstep`, which is undefined when its first edge is the greater.
    expect(fragmentShader).toContain('clamp( ( vLineDistance - edgeRamp.x ) / ( edgeRamp.y - edgeRamp.x ), 0.0, 1.0 )')
    expect(fragmentShader).toContain('clamp( ( vLineDistance - edgeRamp.y ) / ( edgeRamp.z - edgeRamp.y ), 0.0, 1.0 )')
    // A solid line's soft edge replaced the alpha it began with: the number of the whole draw is multiplied in again.
    expect(material.fragmentShader).toContain('alpha = 1.0 - smoothstep( 0.5 - dnorm, 0.5 + dnorm, norm );')
    expect(fragmentShader.indexOf('alpha *= opacity;')).toBeGreaterThan(ramp)
    expect(fragmentShader.match(/#if/g)!.length).toBe(fragmentShader.match(/#endif/g)!.length)
  })

  it('writes the soft edge into the alpha that is blended: the stock edge, a dot’s rim and a square joint take their first branch', async () => {
    const material = await stockMaterial()
    const before = patchFragmentShader(material.fragmentShader)
    const { fragmentShader } = patchRamp({ vertexShader: patchVertexShader(material.vertexShader), fragmentShader: before })
    const either = '#if defined( USE_ALPHA_TO_COVERAGE ) || defined( EDGE_RAMP )'
    const soft = [/\s*float dnorm = fwidth\( norm \);/, /\s*alpha \*= clamp\( 0\.5 - edgeRim, 0\.0, 1\.0 \);/, /\s*alpha = 0\.0;/]
    for (const branch of soft) {
      // The library and corrections 4 and 5 choose by alpha-to-coverage there …
      expect(before).toMatch(new RegExp(`#ifdef USE_ALPHA_TO_COVERAGE${branch.source}`))
      // … and under the ramp's define the same branch is taken without it.
      expect(fragmentShader).toMatch(new RegExp(`${either.replace(/[()|]/g, '\\$&')}${branch.source}`))
    }
    expect(fragmentShader).not.toContain('#ifdef USE_ALPHA_TO_COVERAGE')
  })

  it('draws every fragment at a bend once: a piece keeps the wedge the piece before gave up, and gives up the triangle that piece draws', async () => {
    const material = await stockMaterial()
    const before = { vertexShader: patchVertexShader(material.vertexShader), fragmentShader: patchFragmentShader(material.fragmentShader) }
    const { vertexShader, fragmentShader } = patchRamp(before)

    // Square joints give up a fragment whose nearest point is either end of its piece: the wedge on the outer side
    // of a bend is nobody's, and the triangle on its inner side is both pieces'.
    expect(before.fragmentShader).toContain('edgeSquare > 0.5 && ( params.x <= 0.0 || params.x >= 1.0 )')
    expect(fragmentShader).not.toContain('( params.x <= 0.0 || params.x >= 1.0 )')
    // Under the ramp a piece asks whose the fragment is, with what the library has worked out by then.
    expect(fragmentShader).toContain('edgeSquare > 0.5 && edgeNotOurs()')
    for (const name of ['varying vec4 worldPos;', 'varying vec3 worldStart;', 'varying vec3 worldEnd;', 'vec2 closestLineToLine(vec3 p1, vec3 p2, vec3 p3, vec3 p4)']) {
      expect(material.fragmentShader).toContain(name)
    }
    const asked = fragmentShader.indexOf('bool edgeNotOurs()')
    expect(asked).toBeGreaterThan(fragmentShader.indexOf('vec2 closestLineToLine('))
    expect(asked).toBeLessThan(fragmentShader.indexOf('void main()'))
    const rule = fragmentShader.slice(asked, fragmentShader.indexOf('void main()')).replace(/\s+/g, ' ')
    // The line of sight is the same whichever piece asks: through the eye under a lens, along the view's depth without one.
    expect(rule).toContain('vec3 edgeEye = isOrthographic ? vec3( worldPos.xy, 0.0 ) : vec3( 0.0, 0.0, 0.0 );')
    expect(rule).toContain('vec3 edgeSight = isOrthographic ? vec3( worldPos.xy, - 1e5 ) : normalize( worldPos.xyz ) * 1e5;')
    // Under a lens that is the stock shader's own sight, so a piece asks of itself what the stock shader asks of it.
    expect(material.fragmentShader).toContain('vec3 rayEnd = normalize( worldPos.xyz ) * 1e5;')
    expect(material.fragmentShader).toContain('vec2 params = closestLineToLine( worldStart, worldEnd, vec3( 0.0, 0.0, 0.0 ), rayEnd );')
    // Beyond its own end a piece draws nothing, as ever.
    expect(rule).toContain('float edgeOwn = closestLineToLine( worldStart, worldEnd, edgeEye, edgeSight ).x;')
    expect(rule).toContain('if ( edgeOwn >= 1.0 ) return true;')
    // The piece before is asked the question it asks of itself: which point of its centre line is nearest.
    expect(rule).toContain('vec2 edgeNear = closestLineToLine( vEdgeBefore, worldStart, edgeEye, edgeSight );')
    // Beyond that piece's end it gave the fragment up: this piece keeps it, behind its own start too (the wedge).
    expect(rule).toContain('if ( edgeNear.x >= 1.0 ) return false;')
    // Before that end this piece keeps nothing behind its start, and nothing that piece draws (the triangle).
    expect(rule).toContain('return edgeOwn <= 0.0 || length( edgeOff ) < 0.5 * linewidth;')

    // Where the piece before began comes with the geometry, and is passed on as the ends of the piece are: seen from the eye.
    expect(material.vertexShader).toContain('vec4 start = modelViewMatrix * vec4( instanceStart, 1.0 );')
    expect(vertexShader).toMatch(/attribute vec3 edgeBefore;\s*varying vec3 vEdgeBefore;\s*void main\(\)/)
    const passedOn = vertexShader.indexOf('vEdgeBefore = ( modelViewMatrix * vec4( edgeBefore, 1.0 ) ).xyz;')
    expect(passedOn).toBeGreaterThan(vertexShader.indexOf('void main()'))
  })

  it('shares a dashed line out as a solid one: it reaches half a width past its ends, and keeps of that the wedge alone, rounded', async () => {
    const material = await stockMaterial()
    const before = { vertexShader: patchVertexShader(material.vertexShader), fragmentShader: patchFragmentShader(material.fragmentShader) }
    const { vertexShader, fragmentShader } = patchRamp(before)

    // While its joints are square a dashed piece ends at its ends (correction 3): the wedge is outside it.
    expect(before.vertexShader).toContain('#define EDGE_JOIN ( 0.5 * linewidth * ( 1.0 - edgeSquare ) )')
    expect(vertexShader).toContain('#define EDGE_JOIN ( 0.5 * linewidth )')
    expect(vertexShader).not.toContain('( 1.0 - edgeSquare )')

    const dashed = fragmentShader.indexOf('#if defined( WORLD_UNITS ) && defined( USE_DASH )\n\t{')
    expect(dashed).toBeGreaterThan(fragmentShader.indexOf('float norm = len / linewidth;'))
    expect(dashed).toBeLessThan(fragmentShader.indexOf('alpha *= mix( 1.0, edgeRamp.w, edgeToFoot ) * ( 1.0 - edgeToGone );'))
    const block = fragmentShader.slice(dashed, fragmentShader.indexOf('#endif', dashed)).replace(/\s+/g, ' ')
    expect(block).toContain('if ( edgeNotOurs() ) alpha = 0.0;')
    expect(block).toContain('else if ( params.x <= 0.0 ) alpha *= 1.0 - smoothstep( 0.5 - edgeRound, 0.5 + edgeRound, norm );')
    // The derivative is taken before either branch.
    expect(block.indexOf('float edgeRound = fwidth( norm );')).toBeLessThan(block.indexOf('if ( edgeNotOurs()'))
    // A whole dashed line is handed none of it.
    expect(before.fragmentShader).not.toContain('edgeNotOurs')
  })

  it('tells each piece where the piece before it began, and a piece that begins where none ends the point behind its own start', () => {
    const geometry = new BufferGeometry()
    // Three pieces round a corner, a gap (a text), and one piece more.
    setPiecesBefore(geometry, [
      [0, 5, 0], [10, 5, 0],
      [10, 5, 0], [12, 5, 1],
      [12, 5, 1], [13, 5, 3],
      [13, 5, 20], [13, 5, 30],
    ])
    const before = geometry.getAttribute('edgeBefore')
    expect((before as { isInstancedBufferAttribute?: boolean }).isInstancedBufferAttribute).toBe(true)
    expect(before.itemSize).toBe(3)
    expect([...before.array]).toEqual([-10, 5, 0, 0, 5, 0, 10, 5, 0, 13, 5, 10])
  })

  it('leaves a line that is whole again the defines it had, so that it is drawn by the program every whole line has', async () => {
    const material = await stockMaterial()
    tuneLineMaterial(material)
    compiled(material)
    const whole = Object.keys(material.defines)

    // While it fades it is see-through, and the library marks such a line as it is compiled.
    setRamp(material, RAMP)
    material.transparent = true
    compiled(material)
    expect(Object.keys(material.defines)).toEqual([...whole, 'EDGE_RAMP', 'USE_LINE_COLOR_ALPHA'])

    // The renderer names a program by the defines BEFORE the library takes its mark off: it goes with the fade.
    setRamp(material, null)
    expect(Object.keys(material.defines)).toEqual(whole)
  })

  it('gives a dotted line that is whole again its defines in the order every dotted line has them: one program for all', async () => {
    const material = await stockMaterial()
    tuneLineMaterial(material)
    material.alphaToCoverage = true
    setRoundDots(material, true)
    const whole = Object.keys(material.defines)
    expect(whole.slice(-2)).toEqual(['USE_ALPHA_TO_COVERAGE', 'EDGE_ROUND_DOTS'])

    // A line that fades does not ask for the canvas's alpha-to-coverage, and asks for it again as it turns whole
    // (EdgeLine.tsx): the library writes that as a define, after the dots' this time.
    setRamp(material, RAMP)
    material.alphaToCoverage = false
    material.alphaToCoverage = true
    expect(Object.keys(material.defines).slice(-3)).toEqual(['EDGE_ROUND_DOTS', 'EDGE_RAMP', 'USE_ALPHA_TO_COVERAGE'])

    setRamp(material, null)
    expect(Object.keys(material.defines)).toEqual(whole)
  })

  it('is left out of both shaders when the library no longer words one of its places as we know it', async () => {
    const material = await stockMaterial()
    const whole = { vertexShader: patchVertexShader(material.vertexShader), fragmentShader: patchFragmentShader(material.fragmentShader) }
    const reworded = { ...whole, vertexShader: whole.vertexShader.replace('float aspect = resolution.x / resolution.y;', 'float aspect = resolution.x / max( resolution.y, 1.0 );') }
    expect(reworded.vertexShader).not.toBe(whole.vertexShader)
    expect(patchRamp(reworded)).toEqual(reworded)
  })

  it('is switched by a define, recompiling only when a line begins or ends to fade, with its numbers in a uniform', async () => {
    const material = await stockMaterial()
    tuneLineMaterial(material)
    const start = material.version
    setRamp(material, null)
    expect(material.version).toBe(start)
    setRamp(material, RAMP)
    expect('EDGE_RAMP' in material.defines).toBe(true)
    expect(material.version).toBe(start + 1)
    expect(material.uniforms.edgeRamp.value.toArray()).toEqual([28, 101, 280, 0.45])
    // Other numbers: no recompile.
    setRamp(material, { full: 252, foot: 179, gone: 0, atFoot: 0.45 })
    expect(material.version).toBe(start + 1)
    expect(material.uniforms.edgeRamp.value.toArray()).toEqual([252, 179, 0, 0.45])
    setRamp(material, null)
    expect('EDGE_RAMP' in material.defines).toBe(false)
    expect(material.version).toBe(start + 2)
  })

  it('never hands the shader two places that are one: the divisions have something to divide by, the way the ramp runs', async () => {
    const material = await stockMaterial()
    tuneLineMaterial(material)
    // One even fall: the foot is where the line is gone.
    setRamp(material, { full: 28, foot: 200, gone: 200, atFoot: 0 })
    let [full, foot, gone] = material.uniforms.edgeRamp.value.toArray() as number[]
    expect([full, foot]).toEqual([28, 200])
    expect(gone).toBeGreaterThan(foot)
    expect(gone).toBeCloseTo(200, 2)
    // The same for a line shown at its target, which fades the other way.
    setRamp(material, { full: 172, foot: 0, gone: 0, atFoot: 0 })
    ;[full, foot, gone] = material.uniforms.edgeRamp.value.toArray() as number[]
    expect([full, foot]).toEqual([172, 0])
    expect(gone).toBeLessThan(foot)
    expect(gone).toBeCloseTo(0, 2)
  })
})
