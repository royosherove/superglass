import type { Line } from '@react-three/drei'
import type { ComponentRef } from 'react'
import { InstancedBufferAttribute, Vector4 } from 'three'
import type { BufferGeometry } from 'three'
import type { LineRamp } from './layout'

/**
 * Corrections to the material of drei's fat lines when their width is in world units, applied to the shader
 * as it is compiled:
 *
 *  1. Width under a parallel camera. The stock shader works out which way is "across the line" from the
 *     direction to the eye, which is only right through a lens. Without one (the 2D view, the orthographic
 *     3D view) lines come out thinner the further they are from the middle of the picture. Here the line of
 *     sight is used instead, so a line is as wide at the edge of the stage as in its centre.
 *  2. Depth across the line. The stock ribbon faces the camera and takes the depth of its centre line across
 *     its whole width. Two connectors crossing on the same layer then each win half of the crossing and look
 *     woven through one another. Here every point of the ribbon takes the depth of the level plane the line
 *     lies in, so crossing connectors agree on their depth and the one drawn later lies cleanly on top.
 *  3. Dashes round a bend. The pieces of a dashed line are drawn with square ends that do not overlap, so on
 *     the outside of every bend a sliver is missing and a dash looks like a comb. Here each piece reaches half
 *     a line width past both its ends (the dash pattern reaching with it), which closes the slivers.
 *  4. Round dots. A dashed line is cut into rectangles; a dotted connector wants discs.
 *  5. Square joints on request. The pieces of a line overlap where they meet (round ends on a solid line,
 *     the reach of correction 3 on a dashed one). Nobody sees that on a solid colour, but a see-through
 *     line would be drawn twice at every joint and look like a string of beads. While `setSquareJoints` is
 *     on, each piece ends exactly where the next begins.
 *  6. Chevrons on request. A dash is a rectangle and says nothing of which way the line runs. With a slant
 *     (`setChevrons`) the pattern begins further back the further a point is from the middle of the line, so
 *     each dash is an arrowhead: the tie of what work waits for points at what holds the work up
 *     (ai-factory-toc.md T2.2). A uniform that is 0 on every other line, which is then the stock dash to the bit.
 *  7. A fade along the line on request. A connector of which one end is shown is fainter the further it runs
 *     from that end (src/geometry/shownStretch.ts). Under the define of `setRamp` the distance along the line,
 *     which the stock shader passes on for a dashed line alone, is passed on for every line, and the alpha is
 *     multiplied by the ramp where the square joints are written. Such a line is blended by the alpha it
 *     writes (fade.ts, `fadeRamp`) and does not ask for the canvas's alpha-to-coverage: with both, the fade is
 *     laid twice and the line speckles. But the library's alpha-to-coverage IS its define, and without it the
 *     stock shader cuts a line's edge, and corrections 4 and 5 a dot's rim and a joint, with `discard`: stair
 *     steps beside the soft edges of every other line. So under the ramp's define those three places take
 *     their first branch, and the soft edge is written into the alpha that is blended. And square joints
 *     (correction 5) leave the wedge on the outer side of a bend to nobody and the thin triangle on its inner
 *     side to both pieces, which nobody sees on a line at a quarter of its strength and everybody on one at
 *     full strength: a pinhole and a bright pixel at every bend of a rounded corner. So each piece of such a
 *     line is told where the piece before it began (`setPiecesBefore`) and asks what that piece makes of a
 *     fragment: the wedge is filled and the triangle drawn, each once, on a solid, a dashed and a dotted line
 *     alike. This correction is laid only on a material that carries the define: every other line is handed
 *     the shader it is handed without it.
 *  8. Two lines on request. A connector that means trust is two lines side by side (look.ts, `TWO_LINES`): the
 *     one line, drawn as wide as the pair, with its middle left out. The gap is a share of the width in a uniform
 *     (`setTwoLines`); at 0 the line is whole. The pieces of a line overlap at every bend, and a middle that each
 *     piece simply left out of itself would leave the end of one piece lying across the gap of the next. So each
 *     piece is told where the piece before it began and where the piece after it ends (`setPiecesBefore`,
 *     `setPiecesAfter`), and draws a fragment only where it is its own: nothing past its end, behind its start
 *     the wedge that the piece before gave up, and in its own stretch only where neither neighbour passes
 *     nearer. Round a bend the outer line goes round outside and the inner one inside, each fragment is drawn
 *     once, and the two lines end open. This correction is laid only on a material that carries its define.
 *
 * All of these are text replacements on the library's shader. Should a future version word its shader
 * differently, a correction that no longer fits is simply left out and the lines fall back to the stock look.
 */

export type EdgeLineObject = ComponentRef<typeof Line>
export type EdgeLineMaterial = EdgeLineObject['material']

/** How far a dashed piece reaches past both its ends (correction 3): not at all while its joints are square. */
const JOIN_REACH = '( 0.5 * linewidth * ( 1.0 - edgeSquare ) )'
/** … and always on a line that fades along its length, whose pieces share out what lies past their ends (correction 7). */
const JOIN_REACH_UNDER_RAMP = '( 0.5 * linewidth )'

const VERTEX_HELPERS = /* glsl */ `
uniform float edgeSquare;

#if defined( WORLD_UNITS ) && defined( USE_DASH )
	#define EDGE_JOIN ${JOIN_REACH}
#else
	#define EDGE_JOIN 0.0
#endif

vec3 edgeSide( vec3 point, vec3 dir, bool throughLens ) {
	vec3 sight = throughLens ? point : vec3( 0.0, 0.0, - 1.0 );
	vec3 side = cross( sight, dir );
	float len = length( side );
	// A line seen exactly end-on has no side: any direction will do, as long as it is not NaN.
	return len > 1e-6 ? side / len : vec3( 1.0, 0.0, 0.0 );
}

// Depth (in normalised device coordinates) of the point where the line of sight through a corner of the
// ribbon meets the level plane through the line. Everything here is in view space.
float edgeDepth( vec3 corner, vec3 centre, float centreDepth, float reach, bool throughLens ) {
	vec3 up = normalize( viewMatrix[ 1 ].xyz );
	vec3 onPlane;
	if ( throughLens ) {
		float rise = dot( corner, up );
		float far = length( corner );
		if ( abs( rise ) < 1e-6 || far < 1e-6 ) return centreDepth;
		// Seen nearly edge-on the plane runs off to the horizon: never slide further than a few line widths.
		float slide = clamp( ( dot( centre, up ) / rise - 1.0 ) * far, - reach, reach );
		onPlane = corner * ( 1.0 + slide / far );
	} else {
		if ( abs( up.z ) < 1e-6 ) return centreDepth;
		onPlane = corner + vec3( 0.0, 0.0, clamp( dot( centre - corner, up ) / up.z, - reach, reach ) );
	}
	vec4 projected = projectionMatrix * vec4( onPlane, 1.0 );
	return projected.z / projected.w;
}
`

/**
 * The rim of a dot is softened over one pixel, measured with a uniform rather than with screen-space
 * derivatives: derivatives are wrong along the borders between the pieces of a line, and a dot on a bend is
 * crossed by several of those borders (it would grow whiskers).
 */
const DOTS = 'EDGE_ROUND_DOTS'
const ROUND_DOTS = /* glsl */ `
#if defined( ${DOTS} ) && defined( USE_DASH )
	{
		float edgeAlong = mod( vLineDistance + dashOffset, dashSize + gapSize ) - 0.5 * dashSize;
		float edgeAcross = 0.5 * linewidth * vUv.x;
		// How far outside the rim of the dot this fragment is, in pixels.
		float edgeRim = ( length( vec2( edgeAlong, edgeAcross ) ) - 0.5 * dashSize ) / max( edgePixel, 1e-6 );
		#ifdef USE_ALPHA_TO_COVERAGE
			alpha *= clamp( 0.5 - edgeRim, 0.0, 1.0 );
		#else
			if ( edgeRim > 0.0 ) discard;
		#endif
	}
#endif
`

/**
 * A solid line in world units ends each piece in a half disc. With square joints the half discs go: a
 * fragment whose nearest point of the piece is one of its two ends belongs to a neighbour (or to nobody).
 * Under alpha-to-coverage the fragment is emptied rather than discarded, after its alpha has been worked
 * out, so the derivatives the soft edges need are taken on every fragment.
 */
const SQUARE_JOINTS = /* glsl */ `
#if defined( WORLD_UNITS ) && ! defined( USE_DASH )
	if ( edgeSquare > 0.5 && ( params.x <= 0.0 || params.x >= 1.0 ) ) {
		#ifdef USE_ALPHA_TO_COVERAGE
			alpha = 0.0;
		#else
			discard;
		#endif
	}
#endif
`

/**
 * Where the stock shader asks whether a fragment is in a dash or in a gap, and the same question with the
 * pattern begun further back by the slant times the distance from the middle of the line (in the units of the
 * dashes, as the dots measure it). At a slant of 0 nothing is added: the stock dash.
 */
const STOCK_DASH = /mod\(\s*vLineDistance\s*\+\s*dashOffset\s*,/
const CHEVRON_DASH = 'mod( vLineDistance + dashOffset + edgeChevron * abs( 0.5 * linewidth * vUv.x ),'

/** The define a line that fades along its length carries (correction 7). */
const RAMP = 'EDGE_RAMP'

/** The stock shader passes the distance along the line on under `USE_DASH` alone: the ramp needs it on every line. */
const RAMP_DISTANCE_DECLARED = /* glsl */ `
#ifndef USE_DASH
	attribute float instanceDistanceStart;
	attribute float instanceDistanceEnd;
	varying float vLineDistance;
#endif
`
const RAMP_DISTANCE = /* glsl */ `
					#ifndef USE_DASH
						vLineDistance = ( position.y < 0.5 ) ? instanceDistanceStart : instanceDistanceEnd;
					#endif
`
/** The first statement of the stock vertex shader that every line runs: the distance is passed on before it. */
const VERTEX_BEGINS = /float\s+aspect\s*=\s*resolution\.x\s*\/\s*resolution\.y\s*;/

/**
 * The strength of the line at this fragment (`edgeRamp`: full, foot, gone, and the strength at the foot): two
 * clamped divisions, which run either way, where `smoothstep` is undefined when its first edge is the greater.
 * A solid line has had its alpha replaced by its soft edge by now, so the one number of the whole draw (the
 * stock `opacity`) is multiplied in again.
 */
const RAMP_FADE = /* glsl */ `
	{
		float edgeToFoot = clamp( ( vLineDistance - edgeRamp.x ) / ( edgeRamp.y - edgeRamp.x ), 0.0, 1.0 );
		float edgeToGone = clamp( ( vLineDistance - edgeRamp.y ) / ( edgeRamp.z - edgeRamp.y ), 0.0, 1.0 );
		alpha *= mix( 1.0, edgeRamp.w, edgeToFoot ) * ( 1.0 - edgeToGone );
		#if defined( WORLD_UNITS ) && ! defined( USE_DASH )
			alpha *= opacity;
		#endif
	}
`
/** The attribute that tells each piece of a line where the piece before it began (`setPiecesBefore`). */
const BEFORE = 'edgeBefore'
const BEFORE_DECLARED = /* glsl */ `
attribute vec3 ${BEFORE};
varying vec3 vEdgeBefore;
`
const BEFORE_PASSED = `vEdgeBefore = ( modelViewMatrix * vec4( ${BEFORE}, 1.0 ) ).xyz;`

/** Where the stock shader finds the point of a piece's centre line nearest to the line of sight (`params`, `rayEnd`, `norm`). */
const NEAREST = /vec2\s+params\s*=\s*closestLineToLine\(/

/**
 * Whose a fragment is, among the pieces of a line that fades. A piece gives up what lies beyond its own end, and
 * asks what the piece BEFORE it makes of the rest by the very question that piece asks of itself (which point
 * of its centre line is nearest to the line of sight). Beyond that piece's end the fragment was given up there:
 * what lies behind this piece's start is kept only there, which is the wedge on the outer side of the bend
 * between the two. Before that end and within the line's width that piece draws the fragment: so this one
 * gives it up, which is the thin triangle on the inner side of the bend where the two lie on one another.
 * Every fragment is drawn once: no pinhole, and no place where a see-through line is laid twice.
 *
 * Both questions are asked along the line of sight through the fragment, which is the same line whichever
 * piece asks: through the eye under a lens, and straight along the view's depth without one (the stock shader
 * looks through the eye always, which under a parallel camera is another line for each piece).
 */
const OURS = /* glsl */ `
#ifdef WORLD_UNITS
	varying vec3 vEdgeBefore;
	bool edgeNotOurs() {
		vec3 edgeEye = isOrthographic ? vec3( worldPos.xy, 0.0 ) : vec3( 0.0, 0.0, 0.0 );
		vec3 edgeSight = isOrthographic ? vec3( worldPos.xy, - 1e5 ) : normalize( worldPos.xyz ) * 1e5;
		float edgeOwn = closestLineToLine( worldStart, worldEnd, edgeEye, edgeSight ).x;
		if ( edgeOwn >= 1.0 ) return true;
		vec2 edgeNear = closestLineToLine( vEdgeBefore, worldStart, edgeEye, edgeSight );
		if ( edgeNear.x >= 1.0 ) return false;
		vec3 edgeOff = vEdgeBefore + ( worldStart - vEdgeBefore ) * edgeNear.x - mix( edgeEye, edgeSight, edgeNear.y );
		return edgeOwn <= 0.0 || length( edgeOff ) < 0.5 * linewidth;
	}
#endif
`
/** Where correction 5 gives up a fragment whose nearest point is either end of its piece, and what it asks under the ramp. */
const JOINT_ENDS = /\(\s*params\.x\s*<=\s*0\.0\s*\|\|\s*params\.x\s*>=\s*1\.0\s*\)/
const JOINT_NOT_OURS = 'edgeNotOurs()'

/**
 * A dashed piece is a bare rectangle with no round ends for square joints to take away. Under the ramp it
 * reaches half a width past both its ends (`JOIN_REACH_UNDER_RAMP`) and is shared out as a solid line's
 * pieces are: of that reach it keeps the wedge alone, rounded as a solid line's is.
 */
const DASHED_JOINTS = /* glsl */ `
#if defined( WORLD_UNITS ) && defined( USE_DASH )
	{
		// Taken on every fragment: a derivative taken inside a branch is undefined on some hardware.
		float edgeRound = fwidth( norm );
		if ( ${JOINT_NOT_OURS} ) alpha = 0.0;
		else if ( params.x <= 0.0 ) alpha *= 1.0 - smoothstep( 0.5 - edgeRound, 0.5 + edgeRound, norm );
	}
#endif
`

/** Where the stock shader and corrections 4 and 5 choose between a soft edge and `discard`, and the choice under the ramp. */
const HARD_OR_SOFT = /#ifdef USE_ALPHA_TO_COVERAGE/g
const SOFT_UNDER_RAMP = `#if defined( USE_ALPHA_TO_COVERAGE ) || defined( ${RAMP} )`

/** The define a line that is drawn as two carries (correction 8), and the attribute that tells each piece where the piece after it ends. */
const TWO = 'EDGE_TWO'
const AFTER = 'edgeAfter'
const AFTER_DECLARED = /* glsl */ `
attribute vec3 ${AFTER};
varying vec3 vEdgeAfter;
`
const AFTER_PASSED = `vEdgeAfter = ( modelViewMatrix * vec4( ${AFTER}, 1.0 ) ).xyz;`

/**
 * Whose a fragment of a pair is. `edgeOff` says how far the line of sight through the fragment passes from a
 * piece and where along the piece it is nearest (0 at its start, 1 at its end). A piece gives up what lies past
 * its own end. Behind its start it keeps what the piece before it gave up: the wedge on the outer side of the
 * bend between the two (and nothing at the start of the line, where the piece before is the line run on
 * backwards). In its own stretch it draws where neither neighbour passes nearer, so on the inner side of a
 * bend, where two pieces lie on one another, neither draws across the gap of the other. A piece that is seen
 * end-on (one that rises between two layers, from above) draws nothing and takes nothing from its neighbours.
 */
const TWO_OURS = /* glsl */ `
#ifdef WORLD_UNITS
	varying vec3 vEdgeBefore;
	varying vec3 vEdgeAfter;
	vec2 edgeOff( vec3 from, vec3 to, vec3 eye, vec3 sight ) {
		// A piece seen exactly end-on has no nearest point (the stock question divides by nought): it is far from every fragment.
		vec3 along = normalize( to - from );
		vec3 look = normalize( sight - eye );
		if ( abs( dot( along, look ) ) > 0.999999 ) return vec2( 1e9, 0.5 );
		vec2 near = closestLineToLine( from, to, eye, sight );
		return vec2( length( from + ( to - from ) * near.x - mix( eye, sight, near.y ) ), near.x );
	}
	bool edgeTwoOurs( vec2 own, vec3 eye, vec3 sight ) {
		if ( own.y >= 1.0 ) return false;
		vec2 before = edgeOff( vEdgeBefore, worldStart, eye, sight );
		if ( own.y <= 0.0 ) return before.y > 1.0 - 1e-4;
		// Where two pieces are as near as each other both draw: a seam would show the page through a line.
		float tie = 0.01 * linewidth;
		return before.x >= own.x - tie && edgeOff( worldEnd, vEdgeAfter, eye, sight ).x >= own.x - tie;
	}
#endif
`
/**
 * The two lines, where the alpha is final: of what is the piece's own, the ring between half the gap and half
 * the width, both rims soft over a pixel (`edgePixel`, as the dots: a derivative is wrong where pieces meet).
 * The line of sight is the one correction 7 asks along.
 */
const TWO_GAP = /* glsl */ `
#ifdef WORLD_UNITS
	if ( edgeTwo > 0.0 ) {
		vec3 edgeEye = isOrthographic ? vec3( worldPos.xy, 0.0 ) : vec3( 0.0, 0.0, 0.0 );
		vec3 edgeSight = isOrthographic ? vec3( worldPos.xy, - 1e5 ) : normalize( worldPos.xyz ) * 1e5;
		vec2 edgeOwn = edgeOff( worldStart, worldEnd, edgeEye, edgeSight );
		float edgeIn = 0.0;
		if ( edgeTwoOurs( edgeOwn, edgeEye, edgeSight ) ) {
			float edgePx = max( edgePixel, 1e-6 );
			edgeIn = clamp( 0.5 + ( 0.5 * linewidth - edgeOwn.x ) / edgePx, 0.0, 1.0 ) * clamp( 0.5 + ( edgeOwn.x - 0.5 * edgeTwo * linewidth ) / edgePx, 0.0, 1.0 );
		}
		#ifdef USE_ALPHA_TO_COVERAGE
			#ifdef USE_DASH
				alpha *= edgeIn;
			#else
				alpha = edgeIn;
			#endif
		#else
			if ( edgeIn < 0.5 ) discard;
		#endif
	}
#endif
`

/** One correction: every place it touches in the stock vertex shader, and what goes there instead. */
type Correction = Array<[find: RegExp, replacement: string]>

const MAIN = /void\s+main\s*\(\s*\)/
/** Where the alpha of a fragment is final. */
const COLOUR = /vec4\s+diffuseColor\s*=\s*vec4\(\s*diffuse\s*,\s*alpha\s*\)\s*;/

const VERTEX_CORRECTIONS: Correction[] = [
  // 1. Width under a parallel camera.
  [
    [/normalize\(\s*cross\(\s*start\.xyz\s*,\s*worldDir\s*\)\s*\)/, 'edgeSide( start.xyz, worldDir, perspective )'],
    [/normalize\(\s*cross\(\s*end\.xyz\s*,\s*worldDir\s*\)\s*\)/, 'edgeSide( end.xyz, worldDir, perspective )'],
  ],
  // 2. Depth of the level plane instead of the depth of the centre line.
  [
    [
      /clip\.z\s*=\s*clipPose\.z\s*\*\s*clip\.w\s*;/,
      'clip.z = edgeDepth( worldPos.xyz, ( position.y < 0.5 ) ? start.xyz : end.xyz, clipPose.z, 4.0 * linewidth, perspective ) * clip.w;',
    ],
  ],
  // 3. Dashed pieces that overlap at their joints.
  [
    [
      /dashScale\s*\*\s*instanceDistanceStart\s*:\s*dashScale\s*\*\s*instanceDistanceEnd/,
      'dashScale * ( instanceDistanceStart - EDGE_JOIN ) : dashScale * ( instanceDistanceEnd + EDGE_JOIN )',
    ],
    [
      // The end of the block that lengthens a solid line for its round caps: dashed lines get an else branch.
      /(offset\.z\s*\+=\s*0\.5\s*;\s*)#endif/,
      '$1#else\n\t\t\t\t\t\t\tstart.xyz -= worldDir * EDGE_JOIN;\n\t\t\t\t\t\t\tend.xyz += worldDir * EDGE_JOIN;\n\t\t\t\t\t\t#endif',
    ],
  ],
]

/**
 * The vertex shader with every correction that fits it applied. A correction is all or nothing: one whose
 * places cannot all be found is left out entirely. A shader none of them fit comes back untouched.
 */
export function patchVertexShader(source: string): string {
  if (!MAIN.test(source)) return source
  let patched = source
  for (const correction of VERTEX_CORRECTIONS) {
    if (!correction.every(([find]) => find.test(patched))) continue
    for (const [find, replacement] of correction) patched = patched.replace(find, replacement)
  }
  return patched === source ? source : patched.replace(MAIN, `${VERTEX_HELPERS}\nvoid main()`)
}

/**
 * The fragment shader with round dots and square joints available, or untouched when it is not the shader
 * we know. Square joints need more of the stock wording than round dots do, and are left out on their own
 * when that wording has changed.
 */
export function patchFragmentShader(source: string): string {
  const alpha = /float\s+alpha\s*=\s*opacity\s*;/
  if (!alpha.test(source) || !MAIN.test(source)) return source
  // Where the alpha is final, and the nearest point of the piece that the stock shader has worked out by then.
  const square = COLOUR.test(source) && NEAREST.test(source)
  return source
    .replace(MAIN, 'uniform float edgePixel;\nuniform float edgeSquare;\nuniform float edgeChevron;\nvoid main()')
    // Before the dots are written in: theirs is a pattern of its own, and the first one found must be the stock one.
    .replace(STOCK_DASH, CHEVRON_DASH)
    .replace(alpha, (declaration) => `${declaration}\n${ROUND_DOTS}`)
    .replace(COLOUR, (declaration) => (square ? `${SQUARE_JOINTS}\n${declaration}` : declaration))
}

/** The two shaders of a line. */
export interface LineShaders {
  vertexShader: string
  fragmentShader: string
}

/**
 * Correction 7 on the two shaders of a line, the other corrections applied: both with the fade along the line,
 * or both as they came where the library no longer words one of its places as we know it. The line is then
 * drawn without its fade rather than not at all: a fragment shader that reads a distance its vertex shader
 * does not pass on does not link.
 */
export function patchRamp({ vertexShader, fragmentShader }: LineShaders): LineShaders {
  const fits =
    [vertexShader, fragmentShader].every((source) => MAIN.test(source)) && VERTEX_BEGINS.test(vertexShader) && COLOUR.test(fragmentShader) && NEAREST.test(fragmentShader)
  if (!fits) return { vertexShader, fragmentShader }
  return {
    vertexShader: vertexShader
      .replace(JOIN_REACH, JOIN_REACH_UNDER_RAMP)
      .replace(MAIN, `${RAMP_DISTANCE_DECLARED}${BEFORE_DECLARED}\nvoid main()`)
      .replace(VERTEX_BEGINS, (statement) => `${RAMP_DISTANCE}\n\t\t\t\t\t${BEFORE_PASSED}\n\t\t\t\t\t${statement}`),
    fragmentShader: fragmentShader
      .replace(MAIN, `uniform vec4 edgeRamp;\n${OURS}\nvoid main()`)
      .replace(JOINT_ENDS, JOINT_NOT_OURS)
      .replace(HARD_OR_SOFT, SOFT_UNDER_RAMP)
      .replace(COLOUR, (declaration) => `${DASHED_JOINTS}${RAMP_FADE}\n${declaration}`),
  }
}

/**
 * Correction 8 on the two shaders of a line, the other corrections applied: both with the middle that can be
 * left out, or both as they came where the library no longer words one of its places as we know it. The
 * connector is then one line, as every other.
 */
export function patchTwoLines({ vertexShader, fragmentShader }: LineShaders): LineShaders {
  const fits =
    [vertexShader, fragmentShader].every((source) => MAIN.test(source)) && VERTEX_BEGINS.test(vertexShader) && COLOUR.test(fragmentShader) && NEAREST.test(fragmentShader)
  if (!fits) return { vertexShader, fragmentShader }
  return {
    vertexShader: vertexShader
      .replace(JOIN_REACH, JOIN_REACH_UNDER_RAMP)
      .replace(MAIN, `${BEFORE_DECLARED}${AFTER_DECLARED}\nvoid main()`)
      .replace(VERTEX_BEGINS, (statement) => `${BEFORE_PASSED}\n\t\t\t\t\t${AFTER_PASSED}\n\t\t\t\t\t${statement}`),
    fragmentShader: fragmentShader
      .replace(MAIN, `uniform float edgeTwo;\n${TWO_OURS}\nvoid main()`)
      .replace(JOINT_ENDS, (ends) => `( edgeTwo <= 0.0 && ${ends} )`)
      .replace(COLOUR, (declaration) => `${TWO_GAP}\n${declaration}`),
  }
}

const TUNED = 'arch3dEdgeLine'

/** Applies the corrections above to a line's material. Safe to call again on the same material. */
export function tuneLineMaterial(material: EdgeLineMaterial): void {
  if (material.userData[TUNED]) return
  material.userData[TUNED] = true
  const compile = material.onBeforeCompile
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.vertexShader = patchVertexShader(shader.vertexShader)
    shader.fragmentShader = patchFragmentShader(shader.fragmentShader)
    // Only a line that fades along its length: every other line compiles the very text it always did.
    if (RAMP in this.defines) Object.assign(shader, patchRamp(shader))
    // And only a line that is drawn as two.
    if (TWO in this.defines) Object.assign(shader, patchTwoLines(shader))
  }
  // Programs are shared between materials with the same key: keep these apart from untouched fat lines.
  material.customProgramCacheKey = () => TUNED
  material.uniforms.edgePixel = { value: 1 }
  material.uniforms.edgeSquare = { value: 0 }
  material.uniforms.edgeChevron = { value: 0 }
  material.uniforms.edgeRamp = { value: new Vector4(0, 1, 2, 1) }
  material.needsUpdate = true
}

/**
 * Makes the dashes of a (dashed) line chevrons: `slant` is how far the pattern begins further back for each
 * unit a point stands off the middle of the line. Positive, the chevrons point at the end of the line; negative,
 * at its start; 0, plain dashes. A uniform: it changes with no recompile, and only tuned materials have it.
 */
export function setChevrons(material: EdgeLineMaterial, slant: number): void {
  const uniform = material.uniforms.edgeChevron
  if (uniform) uniform.value = Number.isFinite(slant) ? slant : 0
}

/**
 * Draws the line as two with the page between them (correction 8): `gap` is the share of the line's width that
 * its middle leaves out, 0 for a whole line that may open again, null for a line that is one line and no more.
 * A define, as the ramp is: the material is compiled again only when a line becomes two or one, and every line
 * that never was two has the shader, the defines and the uniforms it always had. The gap is a uniform.
 */
export function setTwoLines(material: EdgeLineMaterial, gap: number | null): void {
  const has = TWO in material.defines
  if (has !== (gap !== null)) {
    if (gap !== null) {
      material.defines[TWO] = ''
      material.uniforms.edgeTwo = { value: 0 }
    } else {
      delete material.defines[TWO]
      delete material.uniforms.edgeTwo
    }
    material.needsUpdate = true
  }
  if (gap !== null) material.uniforms.edgeTwo.value = gap > 0 ? Math.min(gap, 1) : 0
}

/** Tells the material how much of the world one screen pixel covers at the line, for soft-edged dots and the rims of two lines. */
export function setPixelSize(material: EdgeLineMaterial, worldPerPixel: number): void {
  const uniform = material.uniforms.edgePixel
  if (uniform) uniform.value = worldPerPixel
}

/** Switches the dashes of a (dashed) line between rectangles and discs. */
export function setRoundDots(material: EdgeLineMaterial, round: boolean): void {
  const has = DOTS in material.defines
  if (has === round) return
  if (round) material.defines[DOTS] = ''
  else delete material.defines[DOTS]
  material.needsUpdate = true
}

/**
 * Ends every piece of the line exactly where the next begins, instead of letting them overlap. For a line
 * that is drawn see-through; a uniform, so it can change every frame of a fade at no cost.
 */
export function setSquareJoints(material: EdgeLineMaterial, square: boolean): void {
  const uniform = material.uniforms.edgeSquare
  if (uniform) uniform.value = square ? 1 : 0
}

/** The define the library gives a see-through line while it is compiled; it means something to a line with colours of its own alone. */
const SEE_THROUGH_MARK = 'USE_LINE_COLOR_ALPHA'

/** The least two places of a ramp stand apart, in world units: the shader divides by what lies between them. */
const RAMP_APART = 1e-3

/** `to`, or a hair beyond `from` the way the ramp runs where the two are one place. */
function apart(from: number, to: number, way: number): number {
  return Math.abs(to - from) < RAMP_APART ? from + way * RAMP_APART : to
}

/**
 * Fades the line along its length by `ramp` (correction 7), or not at all with null. A define, as round dots
 * are: the material is compiled again only when a line begins or ends to fade, and its numbers are uniforms.
 */
export function setRamp(material: EdgeLineMaterial, ramp: LineRamp | null): void {
  const has = RAMP in material.defines
  if (has !== (ramp !== null)) {
    if (ramp) material.defines[RAMP] = ''
    else {
      delete material.defines[RAMP]
      // The library's own compile step marks a see-through line (LineMaterial.js, `onBeforeCompile`) and takes the
      // mark off only at the next compile, when the renderer has already named the program by the defines. With
      // the mark left on, a line that is whole again is given a program of its own: the text every whole line
      // has, under another name, kept for as long as the line is.
      delete material.defines[SEE_THROUGH_MARK]
      // And it names a program by its defines IN THE ORDER THEY WERE GIVEN. A line that is whole again asks for the
      // canvas's alpha-to-coverage again (EdgeLine.tsx), which the library writes as a define: now after the
      // dots', where it stood before them. So the dots' define is given again, last, as when the line was made.
      if (DOTS in material.defines) {
        delete material.defines[DOTS]
        material.defines[DOTS] = ''
      }
    }
    material.needsUpdate = true
  }
  const uniform = material.uniforms.edgeRamp
  if (!ramp || !uniform) return
  const way = ramp.gone < ramp.full ? -1 : 1
  const foot = apart(ramp.full, ramp.foot, way)
  ;(uniform.value as Vector4).set(ramp.full, foot, apart(foot, ramp.gone, way), ramp.atFoot)
}

/** One point of a line, as drei is handed it. */
type LinePoint = readonly [x: number, y: number, z: number]

/**
 * Tells each piece of a line that fades along its length where the piece before it began (correction 7), so
 * that it can tell whose each fragment at the bend between the two is. `points` are the pieces as they are
 * drawn, in pairs: [from, to, from, to, …]. A piece that begins where no other ends (the first, and the one after
 * the gap of a text) is told the point straight behind its own start: there is no bend there, and nothing
 * behind its start is its own.
 */
export function setPiecesBefore(geometry: BufferGeometry, points: readonly LinePoint[]): void {
  const pieces = Math.floor(points.length / 2)
  const before = new Float32Array(pieces * 3)
  for (let piece = 0; piece < pieces; piece++) {
    const from = points[2 * piece]
    const to = points[2 * piece + 1]
    const joined = piece > 0 && points[2 * piece - 1].every((value, axis) => value === from[axis])
    before.set(joined ? points[2 * piece - 2] : from.map((value, axis) => 2 * value - to[axis]), piece * 3)
  }
  geometry.setAttribute(BEFORE, new InstancedBufferAttribute(before, 3))
}

/**
 * Tells each piece of a line that is drawn as two where the piece after it ends (correction 8), as
 * `setPiecesBefore` tells it where the piece before it began. A piece that ends where no other begins (the
 * last, and the one before the gap of a text) is told the point straight past its own end.
 */
export function setPiecesAfter(geometry: BufferGeometry, points: readonly LinePoint[]): void {
  const pieces = Math.floor(points.length / 2)
  const after = new Float32Array(pieces * 3)
  for (let piece = 0; piece < pieces; piece++) {
    const from = points[2 * piece]
    const to = points[2 * piece + 1]
    const joined = piece + 1 < pieces && points[2 * piece + 2].every((value, axis) => value === to[axis])
    after.set(joined ? points[2 * piece + 3] : to.map((value, axis) => 2 * value - from[axis]), piece * 3)
  }
  geometry.setAttribute(AFTER, new InstancedBufferAttribute(after, 3))
}
