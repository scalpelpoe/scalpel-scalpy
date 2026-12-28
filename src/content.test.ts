import { readFileSync } from 'node:fs'
import { parseBosses, parseContent } from './content.ts'

const trigger = (body: string) => parseContent(`# Triggers\n\n## T\n${body}`).triggers[0]
const problems = (source: string) => parseContent(source).problems
const inTrigger = (body: string) => problems(`# Triggers\n\n## T\n${body}`)
const starter = () => readFileSync('scalpy.md', 'utf8')

it('reads the starter file with no problems', () => {
  const c = parseContent(starter())
  expect(c.problems).toEqual([])
  expect(c.triggers.length).toBeGreaterThan(0)
})

it('uses the starter values for anything left out', () => {
  const c = parseContent(starter())
  const empty = parseContent('')
  expect(empty.settings).toEqual(c.settings)
  expect(empty.fixed).toEqual(c.fixed)
  expect(empty.problems).toEqual([])
})

it('reads times, counts and buttons', () => {
  const t = trigger('when: death\ndeaths in a row: 3, 5+\ntimes: 3 in 30s\ncooldown: 20m\n\n- Hi: "you" #1\n  button: Ok\n  on death: Told you.')
  expect(t.deathsInARow).toEqual([{ n: 3, orMore: false }, { n: 5, orMore: true }])
  expect(t.times).toEqual({ n: 3, within: 30_000 })
  expect(t.cooldown).toBe(1_200_000)
  expect(t.lines).toEqual([{ text: 'Hi: "you" #1', buttons: [{ label: 'Ok', onDeath: 'Told you.' }] }])
})

it('reads every other key', () => {
  const t = trigger(
    'when: back from afk\nlog: Locked: chest\nwhere: map\nfirst visit: yes\ndeaths in map: 3, 6\n' +
      'after level up: 2m\nafter entering: 20s\naway: 10m to 4h\nidle: 8m\nmood: cross\nalways: yes\n' +
      'comebacks: no\nagain: More\noff: yes\n- x\n  button: A\n  reply: B',
  )
  expect(t).toEqual({
    name: 'T',
    when: 'back from afk',
    log: 'Locked: chest',
    where: 'map',
    firstVisit: true,
    deathsInMap: [{ n: 3, orMore: false }, { n: 6, orMore: false }],
    afterLevelUp: 120_000,
    afterEntering: 20_000,
    away: { min: 600_000, max: 14_400_000 },
    idle: 480_000,
    mood: 'cross',
    cooldown: 0,
    always: true,
    comebacks: false,
    again: 'More',
    off: true,
    lines: [{ text: 'x', buttons: [{ label: 'A', reply: 'B' }] }],
  })
})

it('reads Windows line endings the same way', () => {
  const src = starter().replace(/\r\n/g, '\n')
  expect(parseContent(src.replace(/\n/g, '\r\n'))).toEqual(parseContent(src))
})

it('forgives capitals, spacing and tabs', () => {
  const messy =
    '\uFEFF#triggers\n##  T  \n  When :  Level  UP \nMOOD:Smug\t\nAlways: Yes\nCooldown: 1H 30 min\nTimes: 3 IN 30 S\n' +
    'Deaths In A Row: 3 +\n-No space, {Boss} and { map  deaths }\n\tButton: Ok\n\t\tOn Death:  Bye  \n-\tTabbed'
  const c = parseContent(messy)
  expect(c.problems).toEqual([])
  expect(c.triggers[0]).toMatchObject({
    name: 'T',
    when: 'level up',
    mood: 'smug',
    always: true,
    cooldown: 5_400_000,
    times: { n: 3, within: 30_000 },
    deathsInARow: [{ n: 3, orMore: true }],
  })
  expect(c.triggers[0].lines).toEqual([
    { text: 'No space, {boss} and {map deaths}', buttons: [{ label: 'Ok', onDeath: 'Bye' }] },
    { text: 'Tabbed', buttons: [] },
  ])
})

it('points at a typo and keeps going', () => {
  const c = parseContent('# Triggers\n\n## A\nwhen: death\ncooldwon: 5m\n- One\n\n## B\nwhen: poke\n- Two')
  expect(c.problems).toEqual([{ line: 5, text: 'I don\'t know "cooldwon". Did you mean "cooldown"?' }])
  expect(c.triggers.map((t) => t.lines[0].text)).toEqual(['One', 'Two'])
})

it.each([
  ['when: dying\n- x', 'I don\'t know "dying"'],
  ['when: death\nmood: happy\n- x', 'I don\'t know the mood "happy"'],
  ['when: death\ncooldown: soon\n- x', '"soon" isn\'t a time. Try 30s, 5m or 1h.'],
  ['mood: tip\n- x', 'This trigger needs a "when:" or a "log:"'],
  ['when: death\n- x\n  reply: y', '"reply:" needs a "button:" above it'],
  ['when: death\n- Hi {bos}', 'I don\'t know the word {bos}. Did you mean {boss}?'],
  ['when: death\n- Hi {boss', 'A { or } is missing its partner'],
  ['when: death\nalways: maybe\n- x', '"maybe" isn\'t yes or no.'],
  ['when: death\nwhere: cave\n- x', 'I don\'t know the place "cave"'],
  ['when: death\ndeaths in map: three\n- x', '"three" isn\'t a count'],
  ['when: death\ntimes: often\n- x', '"often" isn\'t a number of times'],
  ['when: death\naway: 4h to 10m\n- x', '"4h to 10m" isn\'t a range'],
  ['when: death\ncooldown:\n- x', '"cooldown:" has nothing after it.'],
  ['when: death\ncooldown 5m\n- x', 'put ":" after "cooldown".'],
  ['when: death\nsay this\n- x', 'A line he says starts with "- ".'],
  ['when: death\ngap: 5m\n- x', '"gap:" goes under "# Settings".'],
  ['when: death\nwhen: poke\n- x', 'already has a "when:"'],
  ['when: death\n- x\nmood: sad', '"mood:" goes above the first "- " line'],
  ['when: death\nbutton: Ok\n- x', '"button:" needs a "- " line above it'],
  ['when: death\n-\n- x', 'This line is empty.'],
])('explains %j', (body, text) => {
  expect(inTrigger(body)[0].text).toContain(text)
})

it.each(['- button: Ok', '-button: Ok', '- Reply : Hm', '- on death: Told you.', '- mood: sad'])(
  'wants the dash gone from %j',
  (bad) => {
    const key = bad.slice(1).split(':')[0].trim().toLowerCase()
    const src = `when: poke\n- a\n${bad}`
    expect(inTrigger(src)).toEqual([{ line: 6, text: `Take the "-" off the front of "${key}:".` }])
    expect(trigger(src)).toMatchObject({ mood: 'idle', lines: [{ text: 'a', buttons: [] }] })
  },
)

it('reports each dashed key, and drops what belongs to a dashed button', () => {
  expect(inTrigger('when: poke\n- a\n- button: Ok\n- reply: Hm').map((p) => p.line)).toEqual([6, 7])
  const src = 'when: poke\n- a\nbutton: A\n- button: B\nreply: b'
  expect(inTrigger(src).map((p) => p.line)).toEqual([7])
  expect(trigger(src).lines[0].buttons).toEqual([{ label: 'A' }])
})

it('does not also ask for a "when:" that only has a dash in front', () => {
  expect(inTrigger('- when: poke').map((p) => p.line)).toEqual([4])
})

it('still says a line with another colon in it', () => {
  expect(trigger('when: poke\n- Hi: "you"').lines[0].text).toBe('Hi: "you"')
})

it.each([
  ['Off you go.', 'off'],
  ['Idle hands.', 'idle'],
  ['Log off already.', 'log'],
  ['When you die, I laugh.', 'when'],
])('offers both readings of %j', (said, key) => {
  expect(inTrigger(`when: poke\n- a\n${said}`)).toEqual([
    { line: 6, text: `If he says this, start it with "- ". If it's a setting, put ":" after "${key}".` },
  ])
})

it('reports one problem for one misspelled "when"', () => {
  expect(inTrigger('wen: death\n- x')).toHaveLength(1)
  expect(inTrigger('when: dying\n- x')).toHaveLength(1)
})

it('drops a third button along with its reply', () => {
  const src = 'when: poke\n- x\nbutton: A\nbutton: B\nbutton: C\nreply: c'
  expect(inTrigger(src)).toEqual([{ line: 8, text: 'A line can have two buttons at most.' }])
  expect(trigger(src).lines[0].buttons).toEqual([{ label: 'A' }, { label: 'B' }])
})

it('wants a different name for each trigger, turned off or not', () => {
  const c = parseContent('# Triggers\n## A\nwhen: poke\noff: yes\n## a\nwhen: poke\noff: yes\ncooldown: x')
  expect(c.triggers).toHaveLength(2)
  expect(c.problems.map((p) => p.line)).toEqual([5, 8])
  expect(c.problems[0].text).toBe('There\'s already a trigger called "a" on line 2. Give this one another name.')
})

it('reads settings and reports the bad ones', () => {
  const c = parseContent('# settings\nGap: 1m\nsize: 300px\nballoon: 6\ncooldown: 5m\nsize: big')
  expect(c.settings).toMatchObject({ gap: 60_000, size: 300, balloon: 6000 })
  expect(c.problems.map((p) => p.line)).toEqual([4, 5, 6])
})

it('reports fixed text that is missing, in line order', () => {
  const c = parseContent('# Fixed text\ngo away: Shoo\nask name: {Name}?\nask yes: {boss}')
  expect(c.fixed['go away']).toBe('Shoo')
  expect(c.fixed['ask name']).toBe('{name}?')
  expect(c.fixed['ask no']).toBe('Someone else')
  expect(c.problems.map((p) => p.line)).toEqual([1, 1, 1, 1, 1, 1, 4])
  expect(c.problems[0].text).toBe('"# Fixed text" is missing "ask no:". He\'ll use "Someone else".')
})

it('copes with a misspelled or missing section', () => {
  const c = parseContent('# Trigers\n## A\nwhen: poke\n# B\nwhen: poke')
  expect(c.triggers.map((t) => t.name)).toEqual(['A', 'B'])
  expect(c.problems.map((p) => p.line)).toEqual([1, 4])
  expect(problems('gap: 1m')[0].line).toBe(1)
})

it('never throws', () => {
  for (const junk of ['##', '#', ':', '-', '# Settings\n- x\nsize:', '## T\n- {', 'constructor: 1', '## T\n__proto__: 1']) {
    expect(() => parseContent(junk)).not.toThrow()
    expect(problems(junk).length).toBeGreaterThan(0)
  }
})

it('reads boss names', () => {
  expect(parseBosses('> note\nMavenBoss: the Maven').get('mavenboss')).toBe('the Maven')
  expect(parseBosses(readFileSync('bosses.txt', 'utf8')).get('1_labyrinth_boss_1')).toBe('Izaro')
})
