import { DEFAULTS, loadSettings, normalizeSettings, saveSettings, settingsFilePath } from './settings.js'

export const API_BASE = '/api/dsh-web-distill'
const JSON_HEADERS = { 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8' }

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: JSON_HEADERS })
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

async function readJsonBody(request) {
  try {
    return await request.json()
  } catch {
    return null
  }
}

function settingsPayload(body) {
  if (body && typeof body === 'object' && body.settings && typeof body.settings === 'object') {
    return body.settings
  }
  return body && typeof body === 'object' ? body : {}
}

export function registerSettingsApi(ctx) {
  ctx.effect(
    () => ctx.connection.fetch.register({
      path: `${API_BASE}/settings`,
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          if (request.method === 'GET' || request.method === 'HEAD') {
            if (request.method === 'HEAD') {
              return new Response(null, { status: 200, headers: { 'cache-control': 'no-store' } })
            }
            return json({
              ok: true,
              settings: loadSettings(),
              defaults: DEFAULTS,
              path: settingsFilePath(),
            })
          }
          if (request.method !== 'POST') return json({ ok: false, error: 'method not allowed' }, 405)
          const body = await readJsonBody(request)
          if (!body || typeof body !== 'object') {
            return json({ ok: false, error: 'invalid JSON body' }, 400)
          }
          const next = saveSettings(settingsPayload(body))
          return json({ ok: true, settings: next, defaults: DEFAULTS, path: settingsFilePath() })
        } catch (error) {
          return json({ ok: false, error: errorMessage(error) }, 400)
        }
      },
    }),
    'dsh-web-distill: settings route'
  )

  ctx.effect(
    () => ctx.connection.fetch.register({
      path: `${API_BASE}/test`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          if (request.method !== 'POST') return json({ ok: false, error: 'method not allowed' }, 405)
          const body = await readJsonBody(request)
          if (!body || typeof body !== 'object') {
            return json({ ok: false, error: 'invalid JSON body' }, 400)
          }
          const settings = normalizeSettings({ ...loadSettings(), ...settingsPayload(body) })
          const { testConnection } = await import('./browser.js')
          const result = await testConnection(settings)
          return json(result)
        } catch (error) {
          return json({ ok: false, error: errorMessage(error) }, 400)
        }
      },
    }),
    'dsh-web-distill: test route'
  )
}
