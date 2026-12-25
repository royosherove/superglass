import { describe, expect, it } from 'vitest'
import { VARIABLES, variableWritten } from '../../src/api/variables.mjs'
import { SPEECH_SERVICES } from '../../src/ui/voice/words'
import { speechServices } from './speechServices'

/** A key that no service ever gave: plainly made up. */
const KEY = 'made-up-key-of-no-service-0041'

describe('the speech services that the page has a row for', () => {
  it('are the services that a server can make, id by id and name by name, in the order of the server', () => {
    const everyKey = Object.fromEntries(SPEECH_SERVICES.map((service) => [variableWritten(service.variable), KEY]))
    expect(speechServices(everyKey).map(({ id, name }) => [id, name])).toEqual(SPEECH_SERVICES.map(({ id, name }) => [id, name]))
  })

  it('are each handed to a server by the variable that its row names, and by no other', () => {
    for (const service of SPEECH_SERVICES) expect(speechServices({ [variableWritten(service.variable)]: KEY }).map((made) => made.id)).toEqual([service.id])
  })

  it('are all that a server makes: with a key under every variable of the app that names one, no service stands that the page has no row for', () => {
    const everyKey = Object.fromEntries(VARIABLES.filter((name) => name.endsWith('_KEY')).map((name) => [variableWritten(name), KEY]))
    expect(speechServices(everyKey).map((made) => made.id)).toEqual(SPEECH_SERVICES.map((service) => service.id))
  })
})
