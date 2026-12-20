import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { htmlToMarkdown } from './markdown.js'
import { normalizeSettings } from './settings.js'

async function loadChromium() {
  const mod = await import('playwright-core')
  const chromium = mod.chromium ?? mod.default?.chromium
  if (!chromium || typeof chromium.connectOverCDP !== 'function') {
    throw new Error('playwright-core chromium export is unavailable')
  }
  return chromium
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

async function cdpVersion(cdpUrl, timeoutMs = 1500) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(new URL('/json/version', cdpUrl), {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    })
    if (!response.ok) throw new Error(`CDP answered HTTP ${response.status}`)
    const json = await response.json()
    if (!json || typeof json.webSocketDebuggerUrl !== 'string') {
      throw new Error('CDP /json/version has no webSocketDebuggerUrl')
    }
    return json
  } finally {
    clearTimeout(timer)
  }
}

function describeMoli(version) {
  return {
    browser: typeof version.Browser === 'string' ? version.Browser : 'Moli',
    webSocket: version.webSocketDebuggerUrl,
  }
}

function parseLaunchEndpoint(cdpUrl) {
  const url = new URL(cdpUrl)
  if (url.protocol !== 'http:') {
    throw new Error('autoStart only supports a local http:// CDP endpoint')
  }
  if (!LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error('autoStart only works with 127.0.0.1, localhost, or ::1')
  }
  const port = Number(url.port || '80')
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('cdpUrl has an invalid port')
  }
  const host = url.hostname === 'localhost' ? '127.0.0.1' : url.hostname
  return { host, port }
}

async function waitForCdp(cdpUrl, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  let lastError
  while (Date.now() < deadline) {
    try {
      const version = await cdpVersion(cdpUrl, Math.min(1200, Math.max(250, deadline - Date.now())))
      if (version) return version
    } catch (error) {
      lastError = error
    }
    await sleep(200)
  }
  throw lastError instanceof Error ? lastError : new Error('CDP did not answer in time')
}

/**
 * Return the CDP version document, optionally starting a local Moli server.
 * The spawned Moli process is detached and left running for later calls.
 */
export async function ensureCdp(settingsInput = {}) {
  const settings = normalizeSettings(settingsInput)
  try {
    return await cdpVersion(settings.cdpUrl, Math.min(1200, settings.timeoutMs))
  } catch (initialError) {
    if (!settings.autoStart) {
      throw new Error(
        `Moli CDP is not reachable at ${settings.cdpUrl}. Start "moli serve" or enable autoStart and set the Moli executable path in Plugins -> Web distill.`
      )
    }
    if (!settings.moliExe) throw new Error('autoStart is enabled but moliExe is empty')
    const executable = path.resolve(settings.moliExe)
    if (!fs.existsSync(executable)) throw new Error(`Moli executable not found: ${executable}`)

    const { host, port } = parseLaunchEndpoint(settings.cdpUrl)
    const args = ['serve', '--host', host, '--port', String(port)]
    if (settings.profileDir) {
      const profile = path.resolve(settings.profileDir)
      fs.mkdirSync(profile, { recursive: true })
      args.push('--profile-dir', profile)
    }
    if (settings.cookieJar) {
      const cookieJar = path.resolve(settings.cookieJar)
      if (!fs.existsSync(cookieJar)) throw new Error(`Cookie jar file not found: ${cookieJar}`)
      args.push('--cookie', cookieJar)
    }

    const child = spawn(executable, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    })
    let spawnError = null
    child.on('error', (error) => { spawnError = error })
    child.unref()

    try {
      // Cap startup waiting so one slow launch cannot stall a whole research task.
      return await waitForCdp(settings.cdpUrl, Math.min(settings.timeoutMs, 15000))
    } catch (waitError) {
      if (spawnError) throw new Error(`Could not start Moli: ${spawnError.message}`)
      throw new Error(
        `Started Moli at ${executable} but CDP at ${settings.cdpUrl} did not answer within ${Math.min(settings.timeoutMs, 15000)} ms. Check the port, profile folder, and executable. (${waitError.message})`
      )
    }
  }
}

export async function testConnection(settingsInput = {}) {
  const settings = normalizeSettings(settingsInput)
  try {
    const version = await ensureCdp(settings)
    return { ok: true, ...describeMoli(version) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * Detect common anti-bot challenge pages without treating every mention of
 * JavaScript as a challenge.
 */
function detectChallenge({ finalUrl, title, html }) {
  const final = String(finalUrl || '').toLowerCase()
  const titleText = String(title || '').trim()
  const sample = String(html || '').slice(0, 30000).toLowerCase()
  const urlToken = /__cf_chl|cf_chl_rt_tk|cdn-cgi\/challenge-platform|challenge-platform/.test(final)
  const titleToken = /^(just a moment|attention required|access denied|security check|checking your browser|verify you are human)/i.test(titleText)
  const bodyToken = /(verifying your connection|checking your browser|verify you are human|enable javascript and cookies to continue|please wait while we perform a quick security check|complete the security check)/i.test(sample)
  if (urlToken || titleToken || bodyToken) {
    return 'Possible anti-bot challenge page detected; the text below may not be the real page content. Try web_fetch or inject cookies for this site.'
  }
  return ''
}

/**
 * Read one http(s) URL through Moli's CDP endpoint and return canonical page data.
 */
export async function readPage(inputUrl, settingsInput = {}, signal) {
  let requested
  try {
    requested = new URL(String(inputUrl || ''))
  } catch {
    throw new Error('url must be a valid absolute http(s) address')
  }
  if (requested.protocol !== 'http:' && requested.protocol !== 'https:') {
    throw new Error('url must use http:// or https://')
  }
  if (signal?.aborted) {
    const aborted = new Error('Aborted')
    aborted.name = 'AbortError'
    throw aborted
  }

  const settings = normalizeSettings(settingsInput)
  await ensureCdp(settings).catch((error) => {
    if (signal?.aborted) {
      const aborted = new Error('Aborted')
      aborted.name = 'AbortError'
      throw aborted
    }
    throw error
  })

  const startedAt = Date.now()
  const chromium = await loadChromium()
  const browser = await chromium.connectOverCDP(settings.cdpUrl, {
    timeout: Math.min(settings.timeoutMs, 20000),
  })
  let page
  const abortHandler = () => {
    if (page) page.close({ runBeforeUnload: false }).catch(() => {})
  }
  if (signal) signal.addEventListener('abort', abortHandler, { once: true })

  try {
    const context = browser.contexts()[0]
    if (!context) throw new Error('Moli CDP returned no browser context')
    page = await context.newPage()
    page.setDefaultTimeout(settings.timeoutMs)
    const response = await page.goto(requested.toString(), {
      waitUntil: 'domcontentloaded',
      timeout: settings.timeoutMs,
    })
    if (settings.waitMs > 0) await page.waitForTimeout(settings.waitMs)
    if (signal?.aborted) {
      const aborted = new Error('Aborted')
      aborted.name = 'AbortError'
      throw aborted
    }

    const finalUrl = page.url()
    const pageTitle = (await page.title().catch(() => '')) || ''
    const html = await page.content()
    const status = typeof response?.status === 'function' ? response.status() : 0
    const converted = htmlToMarkdown(html, {
      url: finalUrl,
      title: pageTitle,
      stripMedia: settings.stripMedia,
      mainContentOnly: settings.mainContentOnly,
    })

    let markdown = converted.markdown
    let truncated = false
    if (markdown.length > settings.maxChars) {
      markdown = markdown.slice(0, settings.maxChars).trimEnd()
      truncated = true
    }

    const challenge = detectChallenge({ finalUrl, title: converted.title || pageTitle, html })
    const warnings = []
    if (challenge) warnings.push(challenge)
    if (status >= 400) warnings.push(`HTTP ${status} error response; the page may be an error document.`)
    const warning = warnings.join(' ')

    return {
      url: requested.toString(),
      finalUrl,
      title: converted.title || pageTitle || finalUrl,
      status,
      challenge: challenge.length > 0,
      warning,
      markdown,
      truncated,
      charCount: markdown.length,
      durationMs: Date.now() - startedAt,
    }
  } catch (error) {
    if (signal?.aborted) {
      const aborted = new Error('Aborted')
      aborted.name = 'AbortError'
      throw aborted
    }
    throw error
  } finally {
    if (signal) signal.removeEventListener('abort', abortHandler)
    try {
      if (page && !page.isClosed()) await page.close({ runBeforeUnload: false })
    } catch {}
    try {
      // Disconnects Playwright; the external Moli CDP server stays alive.
      await browser.close()
    } catch {}
  }
}
