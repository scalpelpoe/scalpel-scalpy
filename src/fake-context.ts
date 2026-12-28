import type { ScalpelPluginContext } from '@scalpelpoe/plugin-sdk'
import type { Rect } from './stage.ts'

type Render = (container: HTMLElement) => (() => void) | void

export const logLine = (message: string) => `2026/12/27 10:00:00 1 a [INFO Client 9] ${message}`
export const area = (id: string, seed = 555) => logLine(`Generating level 80 area "${id}" with seed ${seed}`)
export const HIDEOUT = area('HideoutCanal', 1)
export const MAP = area('MapStrand')
export const FOCUS = logLine('[WINDOW] Gained focus')
export const BLUR = logLine('[WINDOW] Lost focus')
export const LAUNCH = '2026/12/27 10:00:00 ***** LOG FILE OPENING *****'
export const slain = (name = 'Testchar') => logLine(`: ${name} has been slain.`)

/** Only for tests: Scalpel as one window's copy of the plugin sees it. Give two copies one Map to share storage. */
export function fakeContext(stored: Record<string, unknown> | Map<string, unknown> = {}) {
  const data = stored instanceof Map ? stored : new Map(Object.entries(stored))
  const lineHandlers = new Set<(line: string) => void>()
  const visibilityHandlers = new Set<(visible: boolean) => void>()
  const regions: (Rect | null)[] = []
  const renders: Render[] = []

  const mocks = {
    log: vi.fn(),
    unsubscribeLog: vi.fn(),
    openOverlay: vi.fn(),
    closeOverlay: vi.fn(),
    isOverlayVisible: vi.fn(async () => true),
    getRecentLogLines: vi.fn(async (): Promise<string[]> => []),
    getCurrentZone: vi.fn((): { areaLevel: number; areaCode: string } | null => null),
    registerOverlay: vi.fn((_options: unknown, render: Render) => { renders.push(render) }),
    get: vi.fn(async (key: string): Promise<unknown> => data.get(key) ?? null),
    set: vi.fn(async (key: string, value: unknown) => { data.set(key, structuredClone(value)) }),
  }
  const { get, set, unsubscribeLog, ...rest } = mocks
  const subscribe = <T>(handlers: Set<T>, unsubscribed = () => {}) => (handler: T) => {
    handlers.add(handler)
    return () => {
      handlers.delete(handler)
      unsubscribed()
    }
  }
  const ctx = {
    ...rest,
    storage: { get, set },
    onLogLine: subscribe(lineHandlers, unsubscribeLog),
    onOverlayVisibility: subscribe(visibilityHandlers),
    setInteractiveRegion: (rect: Rect | null) => { regions.push(rect) },
  } as unknown as ScalpelPluginContext

  return {
    ctx, data, mocks, regions, renders, lineHandlers, visibilityHandlers,
    send(...lines: string[]) {
      for (const line of lines) for (const handler of [...lineHandlers]) handler(line)
    },
    report(visible: boolean) {
      for (const handler of [...visibilityHandlers]) handler(visible)
    },
  }
}
