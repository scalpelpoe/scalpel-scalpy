import type { PluginTeardown, ScalpelPluginContext } from '@scalpelpoe/plugin-sdk'
import { parseLine } from './log.ts'
import { runOverlay } from './overlay.ts'

// Scalpel loads this file twice: in its main window, where render never runs, and in the overlay window.
let isOverlayWindow = false

export default function activate(ctx: ScalpelPluginContext): PluginTeardown {
  const teardown = openOnceInGame(ctx)
  ctx.registerOverlay({ title: 'Scalpy', mode: 'annotation', hotkeyLabel: 'Toggle Scalpy' }, (container) => {
    isOverlayWindow = true
    return runOverlay(ctx, container)
  })
  return teardown
}

function openOnceInGame(ctx: ScalpelPluginContext): () => void {
  let inBackground = false
  let listening = true
  let unloaded = false

  const unsubscribe = ctx.onLogLine((line) => {
    if (isOverlayWindow) return stopListening()
    const kind = parseLine(line)?.kind
    if (kind === 'blur') inBackground = true
    if (kind === 'focus' || (kind === 'area' && !inBackground)) {
      stopListening()
      void open()
    }
  })

  function stopListening(): void {
    if (!listening) return
    listening = false
    unsubscribe()
  }

  async function open(): Promise<void> {
    const hidden = await ctx.storage.get('hidden').catch(() => null)
    if (hidden !== true && !unloaded && !isOverlayWindow) ctx.openOverlay()
  }

  return () => {
    unloaded = true
    stopListening()
  }
}
