import { Readability } from '@mozilla/readability'
import { parseHTML } from 'linkedom'
import TurndownService from 'turndown'
import { gfm } from 'turndown-plugin-gfm'

const ALWAYS_REMOVE = [
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'canvas',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
]

const MEDIA_SELECTORS = ['img', 'picture', 'video', 'audio', 'source', 'track']

function removeSelectors(document, selectors) {
  for (const selector of selectors) {
    for (const node of document.querySelectorAll(selector)) node.remove()
  }
}

function normalizedText(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function createTurndown(baseUrl) {
  const turndown = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '*',
    strongDelimiter: '**',
    linkStyle: 'inlined',
  })
  turndown.use(gfm)

  turndown.addRule('absoluteLinks', {
    filter(node) {
      if (node.nodeName !== 'A') return false
      const href = (node.getAttribute('href') || '').trim()
      return href.length > 0
    },
    replacement(content, node) {
      const rawHref = (node.getAttribute('href') || '').trim()
      if (/^(javascript:|data:|mailto:|tel:)/i.test(rawHref)) return content
      let href = rawHref
      try {
        href = new URL(rawHref, baseUrl).toString()
      } catch {}
      const text = String(content || '').trim() || href
      const title = (node.getAttribute('title') || '').replace(/"/g, '\\"')
      return `[${text}](${href}${title ? ` "${title}"` : ''})`
    },
  })

  return turndown
}

/**
 * Convert rendered page HTML into readable Markdown.
 * Media elements are dropped before conversion when stripMedia is true.
 * linkedom is used instead of jsdom: DSH's profile resolver crashes on
 * tr46's require("punycode/") when jsdom is imported inside a plugin.
 */
export function htmlToMarkdown(html, options = {}) {
  const {
    url = 'https://example.invalid/',
    title = '',
    stripMedia = true,
    mainContentOnly = true,
  } = options

  const { document } = parseHTML(String(html ?? ''))
  const pageTitle = String(title || document.title || '').trim()

  removeSelectors(document, ALWAYS_REMOVE)
  if (stripMedia) removeSelectors(document, MEDIA_SELECTORS)

  let contentHtml = ''
  let articleTitle = ''

  if (mainContentOnly && document.body) {
    try {
      const clone = document.cloneNode(true)
      const article = new Readability(clone, { charThreshold: 250 }).parse()
      if (article && article.content && String(article.textContent || '').trim().length >= 120) {
        contentHtml = article.content
        articleTitle = String(article.title || '').trim()
      }
    } catch {
      contentHtml = ''
    }
  }

  if (!contentHtml) {
    contentHtml = document.body ? document.body.innerHTML : String(html ?? '')
  }

  const turndown = createTurndown(url)
  let markdown = ''
  try {
    markdown = turndown.turndown(contentHtml)
  } catch {
    markdown = document.body ? document.body.textContent || '' : ''
  }
  markdown = normalizedText(markdown)
  if (!markdown) markdown = 'No readable text content was found on the page.'

  const finalTitle = pageTitle || articleTitle || ''
  return { markdown, title: finalTitle }
}
