import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const DEFAULTS = Object.freeze({
  cdpUrl: 'http://127.0.0.1:9222',
  moliExe: '',
  profileDir: '',
  cookieJar: '',
  autoStart: false,
  timeoutMs: 30000,
  waitMs: 800,
  maxChars: 12000,
  mainContentOnly: true,
  stripMedia: true,
})

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function stringValue(value, fallback = '') {
  return typeof value === 'string' ? value.trim() : fallback
}

function integerValue(value, min, max, name) {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number) || !Number.isInteger(number) || number < min || number > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`)
  }
  return number
}

function booleanValue(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

export function normalizeCdpUrl(value) {
  const raw = stringValue(value)
  if (!raw) throw new Error('cdpUrl is required')
  let url
  try {
    url = new URL(raw)
  } catch {
    throw new Error('cdpUrl must be a valid http(s) URL such as http://127.0.0.1:9222')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('cdpUrl must start with http:// or https://')
  }
  url.hash = ''
  url.search = ''
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  return url.toString().replace(/\/$/, '')
}

export function normalizeSettings(input = {}) {
  const source = isObject(input) ? input : {}
  const merged = { ...DEFAULTS, ...source }
  return {
    cdpUrl: normalizeCdpUrl(merged.cdpUrl),
    moliExe: stringValue(merged.moliExe),
    profileDir: stringValue(merged.profileDir),
    cookieJar: stringValue(merged.cookieJar),
    autoStart: booleanValue(merged.autoStart, DEFAULTS.autoStart),
    timeoutMs: integerValue(merged.timeoutMs, 1000, 180000, 'timeoutMs'),
    waitMs: integerValue(merged.waitMs, 0, 60000, 'waitMs'),
    maxChars: integerValue(merged.maxChars, 500, 200000, 'maxChars'),
    mainContentOnly: booleanValue(merged.mainContentOnly, DEFAULTS.mainContentOnly),
    stripMedia: booleanValue(merged.stripMedia, DEFAULTS.stripMedia),
  }
}

export function settingsFilePath() {
  if (process.env.DSH_MOLI_SETTINGS) return path.resolve(process.env.DSH_MOLI_SETTINGS)
  if (process.env.DSH_MOLI_DIR) return path.join(path.resolve(process.env.DSH_MOLI_DIR), 'settings.json')
  if (process.platform === 'win32') return 'D:\\DSH\\moli\\settings.json'
  return path.join(os.homedir(), '.dsh', 'moli', 'settings.json')
}

export function loadSettings() {
  try {
    const raw = fs.readFileSync(settingsFilePath(), 'utf8')
    return normalizeSettings(JSON.parse(raw))
  } catch (error) {
    if (error && error.code === 'ENOENT') return normalizeSettings(DEFAULTS)
    // A malformed settings file must not take down the fallback tool.
    if (error instanceof SyntaxError) return normalizeSettings(DEFAULTS)
    throw error
  }
}

export function saveSettings(patch = {}) {
  const current = loadSettings()
  const next = normalizeSettings({ ...current, ...(isObject(patch) ? patch : {}) })
  const file = settingsFilePath()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(temporary, JSON.stringify(next, null, 2) + '\n', 'utf8')
  fs.renameSync(temporary, file)
  return next
}
