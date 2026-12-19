import { defineTool } from '@deepseek-ai/dsh-tools'
import { registerSettingsApi } from './api.js'
import { registerBrowserTool } from './tool.js'

export const name = 'dsh-web-distill'

export const inject = ['tools', 'connection']

export function apply(ctx) {
  registerBrowserTool(ctx, defineTool)
  registerSettingsApi(ctx)
}
