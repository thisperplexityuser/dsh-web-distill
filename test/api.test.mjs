import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { API_BASE, registerSettingsApi } from '../lib/api.js'

test('settings API reads, saves, and tests CDP', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-web-distill-api-'))
  const previous = process.env.DSH_MOLI_SETTINGS
  process.env.DSH_MOLI_SETTINGS = path.join(directory, 'settings.json')
  const routes = new Map()
  const ctx = {
    effect: (fn) => fn(),
    connection: {
      fetch: {
        register(options) {
          routes.set(options.path, options.fetch)
          return () => {}
        },
      },
    },
  }
  registerSettingsApi(ctx)
  assert.deepEqual([...routes.keys()].sort(), [`${API_BASE}/settings`, `${API_BASE}/test`])

  const server = http.createServer((req, res) => {
    if (req.url === '/json/version') {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ Browser: 'Chrome/156.0.0.0', webSocketDebuggerUrl: 'ws://127.0.0.1:9661/devtools/browser/test' }))
    } else {
      res.statusCode = 404
      res.end('no')
    }
  })
  await new Promise((resolve) => server.listen(9661, '127.0.0.1', resolve))

  try {
    const getSettings = routes.get(`${API_BASE}/settings`)
    const initial = await getSettings(new Request(`http://127.0.0.1:3000${API_BASE}/settings`))
    assert.equal(initial.status, 200)
    const initialBody = await initial.json()
    assert.equal(initialBody.ok, true)
    assert.equal(initialBody.path, process.env.DSH_MOLI_SETTINGS)

    const saved = await getSettings(new Request(`http://127.0.0.1:3000${API_BASE}/settings`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ settings: { cdpUrl: 'http://127.0.0.1:9661', autoStart: false, waitMs: 400, maxChars: 6000 } }),
    }))
    assert.equal(saved.status, 200)
    const savedBody = await saved.json()
    assert.equal(savedBody.ok, true)
    assert.equal(savedBody.settings.cdpUrl, 'http://127.0.0.1:9661')
    assert.equal(savedBody.settings.waitMs, 400)
    assert.match(fs.readFileSync(process.env.DSH_MOLI_SETTINGS, 'utf8'), /9661/)

    const invalid = await getSettings(new Request(`http://127.0.0.1:3000${API_BASE}/settings`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ settings: { cdpUrl: 'javascript:alert(1)' } }),
    }))
    assert.equal(invalid.status, 400)
    assert.equal((await invalid.json()).ok, false)

    const testRoute = routes.get(`${API_BASE}/test`)
    const tested = await testRoute(new Request(`http://127.0.0.1:3000${API_BASE}/test`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ settings: { cdpUrl: 'http://127.0.0.1:9661', autoStart: false } }),
    }))
    assert.equal(tested.status, 200)
    const testBody = await tested.json()
    assert.equal(testBody.ok, true)
    assert.equal(testBody.browser, 'Chrome/156.0.0.0')
  } finally {
    await new Promise((resolve) => server.close(resolve))
    if (previous === undefined) delete process.env.DSH_MOLI_SETTINGS
    else process.env.DSH_MOLI_SETTINGS = previous
    fs.rmSync(directory, { recursive: true, force: true })
  }
})
