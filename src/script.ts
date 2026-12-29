import type { ScalpelPluginContext } from '@scalpelpoe/plugin-sdk'
import bossList from '../bosses.txt?raw'
import { version } from '../manifest.json'
import script from '../scalpy.md?raw'
import { type Content, parseBosses, parseContent } from './content.ts'

export interface Script { content: Content; bosses: Map<string, string> }

interface Files {
  script: string
  bosses: string
  /** Of Scalpy, when he downloaded them. A newer one comes with newer files than these. */
  version: string
}

/** A push to main reaches everybody the next time Scalpel starts. */
const SOURCE = 'https://raw.githubusercontent.com/scalpelpoe/scalpel-scalpy/main/'
/** He can't say anything until he has his lines. */
const PATIENCE = 3000

/** What he says and when, newest first: from GitHub, from the last time that worked, or what he was built with. */
export async function loadScript(ctx: ScalpelPluginContext, signal: AbortSignal): Promise<Script> {
  const builtIn = { content: parseContent(script), bosses: parseBosses(bossList) }
  // From "npm run build:local", to try your own scalpy.md.
  if (import.meta.env.MODE === 'own-files') return builtIn

  const kept = await ctx.storage.get('script').then(keptFiles, () => null)
  // Goes on after he has stopped waiting, for the next time.
  const downloading = download(ctx, signal, kept).catch(() => {
    if (!signal.aborted) ctx.log("Couldn't get the newest lines from GitHub.")
    return null
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  const tooLate = new Promise<null>((resolve) => { timer = setTimeout(resolve, PATIENCE, null) })
  const newest = await Promise.race([downloading, tooLate])
  clearTimeout(timer)
  return newest ?? (kept && read(kept)) ?? builtIn
}

async function download(ctx: ScalpelPluginContext, signal: AbortSignal, kept: Files | null): Promise<Script> {
  const get = async (name: string): Promise<string> => {
    const response = await ctx.fetch(SOURCE + name, { signal })
    if (!response.ok) throw new Error(`${name}: ${response.status}`)
    return response.text()
  }
  const [newScript, bosses] = await Promise.all([get('scalpy.md'), get('bosses.txt')])
  const files = { script: newScript, bosses, version }
  const found = read(files)
  if (!found) throw new Error('Nothing in it to say.')
  const isNew = files.script !== kept?.script || files.bosses !== kept.bosses
  // Removing the plugin deletes the storage. Writing would bring it back.
  if (isNew && !signal.aborted) await ctx.storage.set('script', files).catch(() => ctx.log("Couldn't keep the new lines."))
  return found
}

/** Null when it's empty, or isn't what it should be. */
function read(files: Files): Script | null {
  const content = parseContent(files.script)
  const bosses = parseBosses(files.bosses)
  const canTalk = content.triggers.some(({ off, lines }) => !off && lines.length > 0)
  return canTalk && bosses.size > 0 ? { content, bosses } : null
}

function keptFiles(value: unknown): Files | null {
  if (typeof value !== 'object' || value === null) return null
  const files = value as Partial<Record<keyof Files, unknown>>
  if (typeof files.script !== 'string' || typeof files.bosses !== 'string' || files.version !== version) return null
  return { script: files.script, bosses: files.bosses, version }
}
