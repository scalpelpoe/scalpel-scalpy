import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { parseBosses, parseContent } from '../src/content.ts'
import { createReplay, formatReport, parseArgs } from '../src/replay.ts'

const STEAM = 'C:\\Program Files (x86)\\Steam\\steamapps\\common'
const GAMES = ['Path of Exile', 'Path of Exile 2']

const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false
const lines = (path: string) => createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity })
const read = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')

function fail(message: string) {
  console.error(message)
  process.exitCode = 1
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if ('error' in args) return fail(args.error)

  const content = parseContent(read('scalpy.md'))
  if (content.problems.length) {
    return fail(content.problems.map((p) => `scalpy.md line ${p.line}: ${p.text}`).join('\n'))
  }
  const bosses = parseBosses(read('bosses.txt'))

  if (args.path !== undefined && !isFile(args.path)) return fail(`I can't find a log file at ${args.path}`)
  const logs = args.path !== undefined
    ? [{ title: args.path, path: args.path }]
    : GAMES.map((title) => ({ title, path: `${STEAM}\\${title}\\logs\\Client.txt` })).filter((log) => isFile(log.path))
  if (!logs.length) return fail(`I found no logs under ${STEAM}. Give me the path to a Client.txt.`)

  for (const { title, path } of logs) {
    const replay = createReplay(content, bosses, args)
    for await (const line of lines(path)) replay.scan(line)
    for await (const line of lines(path)) replay.play(line)
    console.log(`${formatReport(title, content.triggers, replay.result())}\n`)
  }
}

await main()
