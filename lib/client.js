window.__ModuleLoader__.load({
  id: 'dsh-web-distill',
  meta: () => ({ stylesheets: {} }),
  factory: (require) => {
    const React = require('react')
    const h = React.createElement

    const PACKAGE = 'dsh-web-distill'
    const API = '/api/dsh-web-distill'
    const name = 'dsh-web-distill-settings'
    const inject = ['slots']

    const fallbackDefaults = {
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
    }

    const colors = {
      primary: 'var(--dsw-alias-label-primary, inherit)',
      secondary: 'var(--dsw-alias-label-secondary, rgba(128,128,128,0.95))',
      muted: 'var(--dsw-alias-label-tertiary, rgba(128,128,128,0.8))',
      border: 'var(--dsw-alias-border-l4, rgba(128,128,128,0.26))',
      fieldBg: 'var(--dsw-alias-bg-layer-1, transparent)',
      cardBg: 'var(--dsw-alias-settings-card-fill, transparent)',
      cardStroke: 'var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l2, rgba(128,128,128,0.2)))',
      accent: 'var(--dsw-alias-state-business-primary, #3b82f6)',
      success: 'var(--dsw-alias-state-success-primary, #22c55e)',
      danger: 'var(--dsw-alias-state-error-primary, #ef4444)',
    }

    const fieldStyle = {
      boxSizing: 'border-box',
      width: '100%',
      height: '32px',
      padding: '0 10px',
      borderRadius: '6px',
      border: '0.5px solid ' + colors.border,
      background: colors.fieldBg,
      color: colors.primary,
      font: 'inherit',
      fontSize: '13px',
      lineHeight: '20px',
    }

    const labelStyle = {
      fontSize: '12px',
      fontWeight: 500,
      lineHeight: '18px',
      color: colors.secondary,
    }

    const hintStyle = {
      margin: 0,
      fontSize: '11px',
      lineHeight: '1.5',
      color: colors.muted,
    }

    function apiRequest(path, options) {
      return fetch(API + path, Object.assign({
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'content-type': 'application/json' },
      }, options || {})).then(async (response) => {
        let body = null
        try { body = await response.json() } catch {}
        if (!response.ok && !(body && typeof body === 'object')) {
          throw new Error('HTTP ' + response.status)
        }
        return body
      })
    }

    function Field(props) {
      return h('label', { style: { display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 } },
        h('span', { style: labelStyle }, props.label),
        props.children,
        props.hint ? h('span', { style: hintStyle }, props.hint) : null
      )
    }

    function Check(props) {
      return h('label', {
        style: {
          display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer',
          color: colors.primary, fontSize: '13px', lineHeight: '20px',
        },
      },
        h('input', {
          type: 'checkbox',
          checked: !!props.checked,
          disabled: !!props.disabled,
          onChange: (event) => props.onChange(event.target.checked),
          style: { marginTop: '3px', accentColor: colors.accent },
        }),
        h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } },
          h('span', null, props.label),
          props.hint ? h('span', { style: hintStyle }, props.hint) : null
        )
      )
    }

    function SettingsPanel(props) {
      if (props && props.view && props.view !== 'page') return null
      const [draft, setDraft] = React.useState(null)
      const [path, setPath] = React.useState('')
      const [loading, setLoading] = React.useState(true)
      const [saving, setSaving] = React.useState(false)
      const [testing, setTesting] = React.useState(false)
      const [message, setMessage] = React.useState('')
      const [error, setError] = React.useState('')
      const [testResult, setTestResult] = React.useState(null)

      React.useEffect(() => {
        let cancelled = false
        apiRequest('/settings', { method: 'GET', headers: {} })
          .then((data) => {
            if (cancelled) return
            if (data && data.ok) {
              setDraft(Object.assign({}, fallbackDefaults, data.settings || {}))
              setPath(String(data.path || ''))
              setError('')
            } else {
              setDraft(Object.assign({}, fallbackDefaults))
              setError((data && data.error) || 'Could not load settings')
            }
          })
          .catch(() => {
            if (!cancelled) {
              setDraft(Object.assign({}, fallbackDefaults))
              setError('Could not load settings')
            }
          })
          .finally(() => {
            if (!cancelled) setLoading(false)
          })
        return () => { cancelled = true }
      }, [])

      const update = (key, value) => {
        setDraft((prev) => Object.assign({}, prev || {}, { [key]: value }))
        setMessage('')
        setError('')
        setTestResult(null)
      }

      const save = async () => {
        if (!draft) return
        setSaving(true)
        setMessage('')
        setError('')
        try {
          const data = await apiRequest('/settings', {
            method: 'POST',
            body: JSON.stringify({ settings: draft }),
          })
          if (data && data.ok) {
            setDraft(Object.assign({}, fallbackDefaults, data.settings || draft))
            setPath(String(data.path || path))
            setMessage('Settings saved. The next browser_read call uses them.')
          } else {
            setError((data && data.error) || 'Save failed')
          }
        } catch {
          setError('Save failed')
        } finally {
          setSaving(false)
        }
      }

      const test = async () => {
        if (!draft) return
        setTesting(true)
        setMessage('')
        setError('')
        setTestResult(null)
        try {
          const data = await apiRequest('/test', {
            method: 'POST',
            body: JSON.stringify({ settings: draft }),
          })
          setTestResult(data || { ok: false, error: 'No response' })
        } catch {
          setTestResult({ ok: false, error: 'Test request failed' })
        } finally {
          setTesting(false)
        }
      }

      const disabled = loading || saving || testing

      return h('div', {
        'data-dsh-web-distill-settings': '',
        dir: 'ltr',
        style: {
          display: 'flex', flexDirection: 'column', gap: '12px',
          maxWidth: '760px', minWidth: 0, color: colors.primary, font: 'inherit',
          textAlign: 'left',
        },
      },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
          h('h3', { style: { margin: 0, fontSize: '16px', fontWeight: 600, lineHeight: '1.35' } }, 'Web distill'),
          h('p', { style: { margin: 0, fontSize: '12px', lineHeight: '1.55', color: colors.muted } },
            'Local CDP fallback reader. web_search and web_fetch stay on AnySearch; browser_read is only the extra fallback tool.'
          )
        ),
        h('div', {
          style: {
            display: 'flex', flexDirection: 'column', gap: '12px',
            padding: '14px', borderRadius: '12px',
            border: '0.5px solid ' + colors.cardStroke, background: colors.cardBg,
          },
        },
          h(Field, { label: 'CDP endpoint', hint: 'Moli serve address. Default port 9222.' },
            h('input', {
              type: 'url', style: fieldStyle, value: draft ? draft.cdpUrl : '', disabled,
              placeholder: 'http://127.0.0.1:9222', spellCheck: false,
              onChange: (event) => update('cdpUrl', event.target.value),
            })
          ),
          h(Field, { label: 'Moli executable', hint: 'Full path to moli.exe. Needed when auto-start is on.' },
            h('input', {
              type: 'text', style: fieldStyle, value: draft ? draft.moliExe : '', disabled,
              placeholder: 'D:\\path\\to\\moli.exe', spellCheck: false,
              onChange: (event) => update('moliExe', event.target.value),
            })
          ),
          h(Field, { label: 'Moli profile folder', hint: 'Cookies and sessions live in this folder. Leave empty to use Moli defaults.' },
            h('input', {
              type: 'text', style: fieldStyle, value: draft ? draft.profileDir : '', disabled,
              placeholder: 'D:\\DSH\\moli\\profile', spellCheck: false,
              onChange: (event) => update('profileDir', event.target.value),
            })
          ),
          h(Field, { label: 'Cookie jar file (optional)', hint: 'Netscape cookie file for moli serve --cookie. Use only selected-site cookies; applies when auto-start launches Moli.' },
            h('input', {
              type: 'text', style: fieldStyle, value: draft ? draft.cookieJar : '', disabled,
              placeholder: 'D:\\DSH\\moli\\cookies.txt', spellCheck: false,
              onChange: (event) => update('cookieJar', event.target.value),
            })
          ),
          h(Check, {
            label: 'Auto-start Moli when CDP is closed',
            hint: 'Runs moli.exe serve with the endpoint and profile above; the process stays running.',
            checked: !!(draft && draft.autoStart),
            disabled,
            onChange: (value) => update('autoStart', value),
          }),
          h(Check, {
            label: 'Extract the main readable content only',
            hint: 'Uses Mozilla Readability and falls back to the page body when it finds too little text.',
            checked: !(draft && draft.mainContentOnly === false),
            disabled,
            onChange: (value) => update('mainContentOnly', value),
          }),
          h(Check, {
            label: 'Remove image, video and media placeholders',
            hint: 'Moli already skips loading them; this also removes their links from the Markdown.',
            checked: !(draft && draft.stripMedia === false),
            disabled,
            onChange: (value) => update('stripMedia', value),
          }),
          h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '10px' } },
            h('div', { style: { flex: '1 1 140px', minWidth: 0 } },
              h(Field, { label: 'Timeout (ms)', hint: 'Page navigation limit (1000–180000).' },
                h('input', {
                  type: 'number', min: 1000, max: 180000, step: 500, style: fieldStyle,
                  value: draft ? draft.timeoutMs : 30000, disabled,
                  onChange: (event) => update('timeoutMs', Number(event.target.value)),
                })
              )
            ),
            h('div', { style: { flex: '1 1 140px', minWidth: 0 } },
              h(Field, { label: 'Wait after load (ms)', hint: 'Extra settle time for JavaScript content (0–60000).' },
                h('input', {
                  type: 'number', min: 0, max: 60000, step: 100, style: fieldStyle,
                  value: draft ? draft.waitMs : 800, disabled,
                  onChange: (event) => update('waitMs', Number(event.target.value)),
                })
              )
            ),
            h('div', { style: { flex: '1 1 140px', minWidth: 0 } },
              h(Field, { label: 'Max Markdown chars', hint: 'Output cap per page (500–200000).' },
                h('input', {
                  type: 'number', min: 500, max: 200000, step: 500, style: fieldStyle,
                  value: draft ? draft.maxChars : 12000, disabled,
                  onChange: (event) => update('maxChars', Number(event.target.value)),
                })
              )
            )
          ),
          h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' } },
            h('button', {
              type: 'button', onClick: save, disabled: disabled || !draft,
              'data-dsh-web-distill-save': '',
              style: {
                height: '32px', padding: '0 14px', borderRadius: '6px', border: 0,
                background: colors.accent, color: '#fff', font: 'inherit', fontSize: '13px',
                fontWeight: 600, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.6 : 1,
              },
            }, saving ? 'Saving…' : 'Save settings'),
            h('button', {
              type: 'button', onClick: test, disabled: disabled || !draft,
              'data-dsh-web-distill-test': '',
              style: {
                height: '32px', padding: '0 12px', borderRadius: '6px', cursor: disabled ? 'default' : 'pointer',
                border: '0.5px solid ' + colors.border, background: 'transparent',
                color: colors.primary, font: 'inherit', fontSize: '13px', opacity: disabled ? 0.6 : 1,
              },
            }, testing ? 'Testing…' : 'Test CDP'),
          ),
          message ? h('p', { role: 'status', style: { margin: 0, fontSize: '12px', lineHeight: '1.55', color: colors.success } }, message) : null,
          error ? h('p', { role: 'alert', style: { margin: 0, fontSize: '12px', lineHeight: '1.55', color: colors.danger } }, error) : null,
          testResult ? h('p', {
            role: 'status', 'data-dsh-web-distill-test-result': '',
            style: {
              margin: 0, fontSize: '12px', lineHeight: '1.55',
              color: testResult.ok ? colors.success : colors.danger,
              overflowWrap: 'anywhere',
            },
          }, testResult.ok
            ? 'CDP is reachable: ' + (testResult.browser || 'Moli')
            : 'CDP test failed: ' + (testResult.error || 'unknown error')) : null,
          path ? h('p', { style: hintStyle }, 'Settings file: ' + path) : null
        )
      )
    }

    function apply(ctx) {
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: PACKAGE,
      }, SettingsPanel))
    }

    return { name, inject, apply }
  },
})
