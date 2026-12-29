import type { PluginTeardown, ScalpelPluginContext } from '@scalpelpoe/plugin-sdk'
import { isLaunch, parseLine } from './log.ts'
import { runOverlay } from './overlay.ts'
import { openItemRelay } from './relay.ts'

// Scalpel loads this file twice: in its main window, where render never runs, and in the overlay window.
let isOverlayWindow = false

export default function activate(ctx: ScalpelPluginContext): PluginTeardown {
  const stopOpening = openInGame(ctx)
  const stopItems = passItemsOn(ctx)
  ctx.registerOverlay({ title: 'Scalpy', mode: 'annotation', hotkeyLabel: 'Toggle Scalpy' }, (container) => {
    isOverlayWindow = true
    return runOverlay(ctx, container)
  })
  return () => {
    stopOpening()
    stopItems()
  }
}

/** Scalpel tells only its main window which item you look at. */
function passItemsOn(ctx: ScalpelPluginContext): () => void {
  const relay = openItemRelay()
  let unloaded = false
  // Scalpel unsubscribes this one on unload too.
  ctx.onCurrentItem((item) => {
    if (!unloaded && !isOverlayWindow) relay.send(item)
  })
  return () => {
    unloaded = true
    relay.close()
  }
}

/** Opens him once per launch of the game. */
function openInGame(ctx: ScalpelPluginContext): () => void {
  let armed = true
  let inBackground = false
  let unloaded = false

  // Never unsubscribed here: Scalpel does that on unload, and a second time would lower the count of listeners that
  // all windows share, which could leave his overlay without log lines.
  ctx.onLogLine((line) => {
    if (unloaded || isOverlayWindow) return
    if (isLaunch(line)) {
      armed = true
      inBackground = false
      return
    }
    const kind = parseLine(line)?.kind
    if (kind === 'blur') inBackground = true
    if (kind === 'focus') inBackground = false
    if (armed && !inBackground && (kind === 'focus' || kind === 'area')) {
      armed = false
      void open()
    }
  })

  async function open(): Promise<void> {
    const hidden = await ctx.storage.get('hidden').catch(() => null)
    // One read of the log can bring the focus and its loss together.
    if (inBackground) armed = true
    else if (hidden !== true && !unloaded && !isOverlayWindow) ctx.openOverlay()
  }

  return () => {
    unloaded = true
  }
}
