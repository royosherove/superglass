import { describe, expect, it } from 'vitest'
import { alsoHolds, arrangedSays, BACK_NOT_HERE, mixedSays, oneLane, putBackSays, standsInLanes, VIEWS_STAY } from './words'

describe('the lanes’ sentences', () => {
  it('say what one press did and the two ways back', () => {
    expect(arrangedSays({ shapes: 31, lanes: 4, handOffs: 7, shows: 'Shapes show: Teams', undo: 'Ctrl+Z', kept: 'computer', views: false })).toBe(
      'Arranged 31 shapes in 4 lanes by team. 7 hand-offs between teams cross a lane. Shapes show: Teams. Ctrl+Z puts everything back; the places from before are kept on this computer.',
    )
    expect(arrangedSays({ shapes: 1, lanes: 2, handOffs: 1, shows: null, undo: '⌘Z', kept: 'page', views: false })).toBe(
      'Arranged 1 shape in 2 lanes by team. 1 hand-off between teams crosses a lane. ⌘Z puts everything back; the places from before are kept until this page is closed.',
    )
    expect(arrangedSays({ shapes: 2, lanes: 2, handOffs: 0, shows: null, undo: 'Ctrl+Z', kept: 'computer', views: false })).toContain('No hand-off goes from one team to another.')
  })

  it('says that saved views stay, before the way back, where the drawing has one set by a pose', () => {
    const said = arrangedSays({ shapes: 2, lanes: 2, handOffs: 1, shows: null, undo: 'Ctrl+Z', kept: 'computer', views: true })
    expect(said).toContain(`a lane. ${VIEWS_STAY} Ctrl+Z puts everything back`)
  })

  it('say of a drawing in lanes with no places kept here only what is true of it, and of one that opens in its lanes how to put it back', () => {
    expect(BACK_NOT_HERE).toBe('The shapes were not laid in lanes here: this computer keeps no places from before.')
    expect(standsInLanes('Ctrl+K')).toBe('This drawing stands in lanes by team. Ctrl+K, lanes back, puts the shapes back.')
  })

  it('say the zones that hold more than one team, one lane, the way back and who else stands in a lane’s zones', () => {
    expect(mixedSays(2)).toBe('2 zones hold shapes of more than one team: each stands in the lane of most of its shapes.')
    expect(mixedSays(1)).toBe('1 zone holds shapes of more than one team: it stands in the lane of most of its shapes.')
    expect(oneLane('Platform')).toBe('Every shape is of Platform: there is one lane.')
    expect(putBackSays(31, 'Ctrl+Z')).toBe('Put 31 shapes back where they stood before the lanes. Ctrl+Z brings the lanes back.')
    expect(alsoHolds([{ shapes: 2, team: 'Security' }])).toBe('with 2 shapes of Security in its zones')
    expect(alsoHolds([{ shapes: 2, team: 'Security' }, { shapes: 1, team: 'Data' }])).toBe('with 2 shapes of Security and 1 shape of Data in its zones')
  })
})
