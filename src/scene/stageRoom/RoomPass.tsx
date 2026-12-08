import { addAfterEffect, useFrame } from '@react-three/fiber'
import { useEffect } from 'react'
import { sightSays } from '../../ui/stageRoom/barInRoom'
import { hearPresses } from '../../ui/stageRoom/press'
import { room, ROOM_FRAME_PRIORITY } from './room'

/**
 * THE ONE PASS A FRAME OF THE STAGE'S ROOM, mounted once inside the canvas. In every frame somebody asked for,
 * after the camera's step and before every plate and mark, the room places what was declared (`room.pass`);
 * after the frame is drawn it asks for one more where a book it was told from has changed (`room.settle`). It
 * hears the presses on the drawing, and says what is in sight where no bar over a selection does,
 * for as long as the stage lives. It draws nothing.
 */
export function RoomPass(): null {
  useFrame(room.pass, ROOM_FRAME_PRIORITY)
  useEffect(() => addAfterEffect(room.settle), [])
  useEffect(() => hearPresses(), [])
  useEffect(() => room.sightSays(sightSays), [])
  return null
}
