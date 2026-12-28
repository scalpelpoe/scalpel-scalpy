import { readFileSync } from 'node:fs'
import { type Problem, bossProblems, parseContent } from '../src/content.ts'

const TOO_LONG = 160

const read = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')
const complain = (name: string, problems: Problem[]) => {
  for (const { line, text } of problems) console.error(`${name} line ${line}: ${text}`)
}

const source = read('scalpy.md')
const { triggers, problems } = parseContent(source)
const bosses = bossProblems(read('bosses.txt'))

source.split(/\r\n|\r|\n/).forEach((raw, index) => {
  const line = raw.trim()
  if (/^[>#]/.test(line)) return
  const text = line.replace(/^([-*•–—]|[^:]*:)\s*/, '')
  if (text.length > TOO_LONG) {
    console.warn(`scalpy.md line ${index + 1}: warning, this is ${text.length} characters. Keep it under ${TOO_LONG}.`)
  }
})

complain('scalpy.md', problems)
complain('bosses.txt', bosses)

if (problems.length || bosses.length) {
  process.exitCode = 1
} else {
  const lines = triggers.reduce((sum, trigger) => sum + trigger.lines.length, 0)
  console.log(`scalpy.md is fine: ${triggers.length} triggers, ${lines} lines.`)
}
