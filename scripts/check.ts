import { readFileSync } from 'node:fs'
import { parseContent } from '../src/content.ts'

const TOO_LONG = 160

const source = readFileSync(new URL('../scalpy.md', import.meta.url), 'utf8')
const { triggers, problems } = parseContent(source)

source.split(/\r\n|\r|\n/).forEach((raw, index) => {
  const line = raw.trim()
  if (/^[>#]/.test(line)) return
  const text = line.replace(/^([-*•–—]|[^:]*:)\s*/, '')
  if (text.length > TOO_LONG) {
    console.warn(`scalpy.md line ${index + 1}: warning, this is ${text.length} characters. Keep it under ${TOO_LONG}.`)
  }
})

for (const problem of problems) console.error(`scalpy.md line ${problem.line}: ${problem.text}`)

if (problems.length) {
  process.exitCode = 1
} else {
  const lines = triggers.reduce((sum, trigger) => sum + trigger.lines.length, 0)
  console.log(`scalpy.md is fine: ${triggers.length} triggers, ${lines} lines.`)
}
