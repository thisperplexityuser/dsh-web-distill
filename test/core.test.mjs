import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { readPage } from '../lib/browser.js'
import { htmlToMarkdown } from '../lib/markdown.js'
import { DEFAULTS, loadSettings, normalizeSettings, saveSettings, settingsFilePath } from '../lib/settings.js'
import { TOOL_NAME, registerBrowserTool } from '../lib/tool.js'

const MOLI = 'D:/IDM-Downloads/Compressed/moli-x86_64-pc-windows-msvc/moli-v1.1.32-x86_64-pc-windows-msvc/moli.exe'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('htmlToMarkdown keeps readable text and links while stripping media', () => {
  const html = `<!doctype html><html><head><title>Fixture Page</title></head><body><main><article>
    <h1>Fixture Heading</h1>
    <p>First sentence with enough words to make Readability keep this article together. It has a clear topic sentence and a second sentence for the parser.</p>
    <p>Second paragraph with <a href="/docs">a link</a> that should become absolute.</p>
    <img src="/img.png" alt="photo"><picture><source srcset="/pic.webp"><img src="/pic.png"></picture>
    <video src="/video.mp4"></video>
    <script>document.body.append('SHOULD_NOT_APPEAR')</script>
  </article></main></body></html>`
  const result = htmlToMarkdown(html, {
    url: 'http://127.0.0.1:9999/page',
    stripMedia: true,
    mainContentOnly: true,
  })
  assert.match(result.markdown, /Fixture Heading/)
  assert.match(result.markdown, /First sentence/)
  assert.match(result.markdown, /\[a link\]\(http:\/\/127\.0\.0\.1:9999\/docs\)/)
  assert.doesNotMatch(result.markdown, /img\.png|video\.mp4|pic\.webp/)
  assert.doesNotMatch(result.markdown, /SHOULD_NOT_APPEAR/)
})

test('settings normalize, persist, and reject invalid values', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-web-distill-'))
  const previous = process.env.DSH_MOLI_SETTINGS
  process.env.DSH_MOLI_SETTINGS = path.join(directory, 'settings.json')
  try {
    assert.equal(settingsFilePath(), path.join(directory, 'settings.json'))
    const saved = saveSettings({
      cdpUrl: 'http://127.0.0.1:9222/',
      moliExe: 'C:\\Tools\\moli.exe',
      profileDir: 'D:\\DSH\\moli\\profile',
      cookieJar: '',
      autoStart: true,
      timeoutMs: 12000,
      waitMs: 400,
      maxChars: 6000,
      mainContentOnly: false,
      stripMedia: false,
    })
    assert.equal(saved.cdpUrl, 'http://127.0.0.1:9222')
    assert.equal(saved.autoStart, true)
    assert.equal(saved.waitMs, 400)
    assert.equal(saved.cookieJar, '')
    assert.deepEqual(loadSettings(), saved)
    assert.throws(() => normalizeSettings({ cdpUrl: 'ftp://example.com' }), /http/)
    assert.throws(() => normalizeSettings({ timeoutMs: 10 }), /timeoutMs/)
    assert.throws(() => normalizeSettings({ maxChars: 1 }), /maxChars/)
    assert.equal(normalizeSettings({}).cdpUrl, DEFAULTS.cdpUrl)
  } finally {
    if (previous === undefined) delete process.env.DSH_MOLI_SETTINGS
    else process.env.DSH_MOLI_SETTINGS = previous
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

test('registerBrowserTool registers the fallback tool with a bounded schema', () => {
  let registered = null
  const ctx = { tools: { register(tool) { registered = tool } } }
  const defineTool = (definition) => definition
  registerBrowserTool(ctx, defineTool)
  assert.ok(registered)
  assert.equal(registered.name, TOOL_NAME)
  assert.equal(registered.name, 'browser_read')
  assert.equal(registered.parameters.url.type, 'string')
  assert.equal(registered.parameters.url.required, true)
  assert.equal(registered.output.schema.properties.markdown.type, 'string')
  assert.equal(registered.output.schema.properties.status.type, 'integer')
  assert.equal(registered.output.schema.properties.challenge.type, 'boolean')
  assert.equal(registered.output.schema.properties.warning.type, 'string')
  const rendered = registered.output.render({ url: 'http://example.test' }, {
    url: 'http://example.test', finalUrl: 'http://example.test/', title: 'Example',
    status: 200, challenge: false, warning: '', markdown: 'Body', truncated: false, charCount: 4, durationMs: 10,
  })
  assert.match(rendered[0].text, /HTTP status: 200/)
  assert.match(rendered[0].text, /untrusted external data/)
  assert.match(rendered[0].text, /Body/)
  const warned = registered.output.render({ url: 'http://example.test' }, {
    url: 'http://example.test', finalUrl: 'http://example.test/', title: 'Challenge',
    status: 403, challenge: true, warning: 'Possible anti-bot challenge page detected.',
    markdown: 'Checking browser', truncated: false, charCount: 16, durationMs: 10,
  })
  assert.match(warned[0].text, /Warning: Possible anti-bot challenge page/)
  assert.match(warned[0].text, /HTTP status: 403/)
})

test('readPage reads rendered content through Moli CDP and skips media requests', { timeout: 60000 }, async () => {
  if (!fs.existsSync(MOLI)) return // Skip the live check on machines without this local Moli copy.
  const requests = []
  const server = http.createServer((req, res) => {
    requests.push(req.url)
    if (req.url === '/') {
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.end(`<!doctype html><html><head><title>Moli Fallback Fixture</title></head><body><main><article>
        <h1>Moli Fallback Heading</h1>
        <p>This paragraph exists to give Readability enough readable text to select the article body for the fallback reader.</p>
        <p>It also checks that links survive conversion: <a href="/more">more details</a>.</p>
        <p>Extra filler sentence one adds enough words for a truncation check. Extra filler sentence two repeats the idea to push the Markdown output past the configured cap. Extra filler sentence three makes sure the result is comfortably long. Extra filler sentence four keeps going without adding new facts. Extra filler sentence five adds a little more text. Extra filler sentence six closes this test paragraph.</p>
        <img src="/img.png" alt="photo"><video src="/video.mp4"></video>
        <script>fetch('/api/data').then(r=>r.text()).then(t=>{ const p=document.createElement('p'); p.textContent=t; document.querySelector('article').appendChild(p) })</script>
      </article></main></body></html>`)
    } else if (req.url === '/api/data') {
      res.setHeader('content-type', 'text/plain')
      res.end('DYNAMIC_TEXT_OK')
    } else if (req.url === '/img.png') {
      res.setHeader('content-type', 'image/png')
      res.end('fake-image')
    } else if (req.url === '/video.mp4') {
      res.setHeader('content-type', 'video/mp4')
      res.end('fake-video')
    } else if (req.url === '/missing') {
      res.statusCode = 404
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.end('<html><head><title>Missing Page</title></head><body><main><h1>Not Found</h1><p>The requested page does not exist.</p></main></body></html>')
    } else if (req.url === '/challenge') {
      res.statusCode = 403
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.end('<html><head><title>Just a moment...</title></head><body><h1>Just a moment...</h1><p>Checking your browser before accessing the site.</p><p>Verifying your connection.</p></body></html>')
    } else {
      res.statusCode = 404
      res.end('not found')
    }
  })
  await new Promise((resolve) => server.listen(47894, '127.0.0.1', resolve))

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'moli-fallback-profile-'))
  const child = spawn(MOLI, ['serve', '--host', '127.0.0.1', '--port', '9555', '--profile-dir', profile], {
    stdio: 'ignore',
    windowsHide: true,
  })
  try {
    let ready = false
    for (let i = 0; i < 60; i += 1) {
      try {
        const response = await fetch('http://127.0.0.1:9555/json/version')
        if (response.ok) { ready = true; break }
      } catch {}
      await sleep(200)
    }
    assert.equal(ready, true, 'Moli CDP should become ready')

    const settings = normalizeSettings({
      ...DEFAULTS,
      cdpUrl: 'http://127.0.0.1:9555',
      autoStart: false,
      timeoutMs: 15000,
      waitMs: 700,
      maxChars: 12000,
      mainContentOnly: true,
      stripMedia: true,
    })
    const page = await readPage('http://127.0.0.1:47894/', settings)
    assert.equal(page.title, 'Moli Fallback Fixture')
    assert.match(page.markdown, /Moli Fallback Heading/)
    assert.match(page.markdown, /DYNAMIC/)
    assert.match(page.markdown, /TEXT/)
    assert.match(page.markdown, /OK/)
    assert.match(page.markdown, /\[more details\]\(http:\/\/127\.0\.0\.1:47894\/more\)/)
    assert.doesNotMatch(page.markdown, /img\.png|video\.mp4/)
    assert.equal(page.truncated, false)
    assert.equal(page.status, 200)
    assert.equal(page.challenge, false)
    assert.equal(page.warning, '')
    assert.ok(page.durationMs >= 0)
    assert.deepEqual([...new Set(requests)].sort(), ['/', '/api/data'])

    const capped = await readPage('http://127.0.0.1:47894/', { ...settings, maxChars: 500 })
    assert.equal(capped.truncated, true)
    assert.ok(capped.charCount <= 500)

    const [a, b] = await Promise.all([
      readPage('http://127.0.0.1:47894/', settings),
      readPage('http://127.0.0.1:47894/', settings),
    ])
    assert.match(a.markdown, /Moli Fallback Heading/)
    assert.match(b.markdown, /Moli Fallback Heading/)

    const missing = await readPage('http://127.0.0.1:47894/missing', settings)
    assert.equal(missing.status, 404)
    assert.equal(missing.challenge, false)
    assert.match(missing.warning, /HTTP 404/)
    assert.match(missing.markdown, /Not Found/)

    const challenge = await readPage('http://127.0.0.1:47894/challenge', settings)
    assert.equal(challenge.status, 403)
    assert.equal(challenge.challenge, true)
    assert.match(challenge.warning, /anti-bot challenge page/)
    assert.match(challenge.warning, /HTTP 403/)

    assert.equal(requests.filter((u) => /\.(png|mp4)$/.test(u)).length, 0)
  } finally {
    try { child.kill() } catch {}
    if (process.platform === 'win32' && child.pid) {
      try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }) } catch {}
    }
    await new Promise((resolve) => server.close(resolve))
    fs.rmSync(profile, { recursive: true, force: true })
  }
})
