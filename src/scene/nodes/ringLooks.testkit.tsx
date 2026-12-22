import { useMemo } from 'react'
import type { ReactNode, Ref } from 'react'
import type { Mesh } from 'three'
import { LineSegmentsGeometry } from 'three-stdlib'
import type { WorkingLook } from '../../runDebug/working'

/**
 * What a shape is told in the tests of its rings (NodeRing.test.tsx, WorkRing.test.tsx): which ring of a lens it
 * wears and how far forward it stands, how far it is lit, the ring of work it wears and the stage's one beat,
 * and how present its layer is. A test sets them; the stand-ins below answer by them in the place of the stage
 * contract, of the data flow's side of it and of the scene's text, through a `vi.mock` in the test's own file.
 *
 * Nothing of the scene is loaded here, so a mock can load this file while the scene itself is still loading.
 */

/** A colour a lens gives a group of shapes. */
export const VIOLET = '#8f7df2'

/** What `stationLook(id).tint` answers, by shape; null for a shape that is not named. */
export const tints = new Map<string, string>()
/** What `stationLook(id).emphasis` answers, by shape; 1 for a shape that is not named. */
export const emphasis = new Map<string, number>()
/** How present each layer is (`presenceOpacity`); 1 for a layer that is not named. */
export const layers = new Map<string, number>()
/** What `stationLook(id).lit` answers, by shape; the field is absent for a shape that is not named. */
export const lits = new Map<string, number>()
/** What `nodeWorking(id)` answers, by shape; nothing for a shape that is not named. */
export const workings = new Map<string, WorkingLook>()
/** What `workingBeat()` answers: how full the stage's one beat is. */
export const beat = { full: 1 }

/** No shape is told anything: what an earlier test set is gone. */
export function forgetLooks(): void {
  tints.clear()
  emphasis.clear()
  layers.clear()
  lits.clear()
  workings.clear()
  beat.full = 1
}

/** In the place of src/factory/stage. */
export const stage = {
  stationLook: (id: string) => ({ pulse: 0, emphasis: emphasis.get(id) ?? 1, now: null, badge: null, tint: tints.get(id) ?? null, mark: null, ...(lits.has(id) ? { lit: lits.get(id) } : null) }),
}

/** In the place of src/sim/pulse. */
export const pulse = {
  nodePulse: () => 0,
  nodeWorking: (id: string) => workings.get(id),
  workingBeat: () => beat.full,
  flowIsAnimating: () => false,
}

/** Over what src/scene/layerDive says of a layer's presence. */
export const layerDive = {
  presenceOpacity: (layerId: string) => layers.get(layerId) ?? 1,
}

/** In the place of @react-three/drei: the scene's text and lines need a graphics card and a font file. Stand-ins with the same handles. */
export const drei = {
  Text: ({ ref, children, raycast }: { ref?: Ref<Mesh>; children?: ReactNode; raycast?: Mesh['raycast'] }) => (
    <mesh ref={ref} name="text" userData={{ text: children }} {...(raycast ? { raycast } : null)}>
      <meshBasicMaterial transparent />
    </mesh>
  ),
  Billboard: ({ children, position }: { children?: ReactNode; position?: [number, number, number] }) => <group position={position}>{children}</group>,
  Line: ({ ref, name = 'line', renderOrder, ...asked }: { ref?: Ref<Mesh>; name?: string; renderOrder?: number; segments?: boolean; points?: readonly number[] }) => {
    const { segments, points } = asked
    // The buffer of a line of pieces, as the real line keeps it: one for an array of points, a new one for a new array.
    const pieces = useMemo(() => (segments && points ? new LineSegmentsGeometry().setPositions([...points]) : null), [segments, points])
    return (
      <mesh ref={ref} name={name} userData={{ asked }} renderOrder={renderOrder} raycast={() => null}>
        {pieces && <primitive object={pieces} attach="geometry" />}
        {/* A material with uniforms, as a line's own: one that is tuned (edges/lineMaterial.ts) finds its handles. */}
        <shaderMaterial transparent depthTest={false} depthWrite={false} />
      </mesh>
    )
  },
}
