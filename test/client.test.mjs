import assert from 'node:assert/strict'
import test from 'node:test'

test('client bundle registers the bundle settings panel under the package name', async () => {
  let definition
  globalThis.window = {
    __ModuleLoader__: {
      load(value) { definition = value },
    },
  }
  await import('../lib/client.js')
  assert.equal(definition.id, 'dsh-web-distill')

  const ReactStub = {
    createElement: (...args) => ({ args }),
    useState: (initial) => [initial, () => {}],
    useEffect: () => {},
  }
  const client = definition.factory((id) => {
    if (id === 'react') return ReactStub
    throw new Error(`unexpected require: ${id}`)
  })
  assert.equal(client.name, 'dsh-web-distill-settings')
  assert.ok(client.inject.includes('slots'))

  let slotInjection
  let registration
  const ctx = {
    slots: {
      inject(name, callback) {
        slotInjection = name
        callback()
      },
      register(options, component) {
        registration = { options, component }
      },
    },
  }
  client.apply(ctx)
  assert.equal(slotInjection, 'plugins.bundle.config')
  assert.equal(registration.options.name, 'plugins.bundle.config')
  assert.equal(registration.options.key, 'dsh-web-distill')
  assert.equal(typeof registration.component, 'function')
  assert.equal(registration.component({ view: 'summary' }), null)
})
