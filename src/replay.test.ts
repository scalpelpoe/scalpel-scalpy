import { parseBosses, parseContent } from './content.ts'
import { createReplay, formatReport, parseArgs, type ReplayOptions } from './replay.ts'

const content = parseContent(`
# Triggers
## Away back
when: back from afk
- Welcome back.
## Laugh
when: death
deaths in a row: 2+
always: yes
## Death
when: death
always: yes
- {boss} got you.
- Oh dear.
## Craft
when: failed craft
- It says {reason}
## Respec
when: passive removed
- There goes {passive}.
## Bored
when: idle in town
idle: 1m
- Still here?
## Never
when: poke
- Ow.
`)
const bosses = parseBosses('MavenBoss: the Maven')

const at = (time: string, message: string, day = '2026/12/27') =>
  `${day} ${time} 1 a [INFO Client 9] ${message}`
const area = (id: string, seed = 5) => `Generating level 80 area "${id}" with seed ${seed}`
const slain = (name = 'Testchar') => `: ${name} has been slain.`

function run(lines: string[], options: ReplayOptions = {}) {
  const replay = createReplay(content, bosses, options)
  for (const line of lines) replay.scan(line)
  for (const line of lines) replay.play(line)
  return replay.result()
}

it('counts lines and faces apart', () => {
  const result = run([
    at('10:00:00', area('MapStrand')), at('10:00:01', slain()), at('10:00:02', slain()),
  ])
  expect(result.counts).toEqual({ Death: 1, Laugh: 1 })
  expect(result).toMatchObject({ said: 1, faces: 1 })
})

it('counts every name that never joined the area as the player', () => {
  const result = run([
    at('10:00:00', area('MapStrand')),
    at('10:00:01', slain('Friendchar')),
    at('10:00:02', ': Friendchar has joined the area.'),
    at('10:00:03', slain()),
  ])
  expect(result.counts).toEqual({ Death: 1 })
})

it('says nothing while the game is not focused', () => {
  const result = run([
    at('10:00:00', '[WINDOW] Lost focus'), at('10:00:01', slain()),
    at('10:00:02', '[WINDOW] Gained focus'),
  ])
  expect(result.said).toBe(0)
})

it('greets once per launch, in the first area', () => {
  const greeter = parseContent('# Triggers\n## Hello\nwhen: game started\nalways: yes\n- Hi.\n## Other\nwhen: somebody else died\nalways: yes\n- Not you.')
  const replay = createReplay(greeter, bosses)
  const lines = [
    '2026/12/27 09:59:00 ***** LOG FILE OPENING *****',
    at('10:00:00', area('MapStrand')), at('10:00:05', area('MapBeach')), at('10:00:06', '[WINDOW] Lost focus'),
    '2026/12/27 11:00:00 ***** LOG FILE OPENING *****',
    at('11:01:00', area('MapStrand')),
    at('11:01:01', ': Friendchar has joined the area.'), at('11:01:02', slain('Friendchar')),
  ]
  for (const line of lines) replay.scan(line)
  for (const line of lines) replay.play(line)
  expect(replay.result().counts).toEqual({ Hello: 2, Other: 1 })
})

it('stops after the --until day', () => {
  const lines = [
    at('10:00:00', slain()),
    at('10:00:00', slain('Friendchar'), '2026/12/28'),
    at('10:00:01', ': Testchar has joined the area.', '2026/12/28'),
    at('10:00:02', area('MapBossLater'), '2026/12/28'),
  ]
  const result = run(lines, { until: '2026/12/27' })
  expect(result.counts).toEqual({ Death: 1 })
  expect(result.unlisted).toEqual([])
})

it('ticks in town, unless idle is off', () => {
  const lines = [at('10:00:00', area('HideoutCanal', 1)), at('10:05:00', ': Something happened.')]
  expect(run(lines).counts).toEqual({ Bored: 1 })
  expect(run(lines, { idle: false }).counts).toEqual({})
})

it('has the random ones too', () => {
  const random = parseContent('# Triggers\n## Now and then\nwhen: randomly\nevery: 5m to 5m\nwhere: map\n- Hi.')
  const replay = createReplay(random, bosses)
  for (const line of [
    at('10:00:00', area('MapStrand')), at('10:06:00', ': Something happened.'), at('10:12:00', area('HideoutCanal', 1)),
    at('11:00:00', ': Something happened.'),
  ]) replay.play(line)
  expect(replay.result().counts).toEqual({ 'Now and then': 2 })
})

it('has the time in a map too', () => {
  const nice = parseContent('# Triggers\n## Nice\nwhen: time in map\nafter: 69s\n- Nice.')
  const replay = createReplay(nice, bosses)
  for (const line of [
    at('10:00:00', area('MapStrand')), at('10:01:00', area('HideoutCanal', 1)), at('10:10:00', area('MapStrand')),
    at('10:30:00', ': Something happened.'),
  ]) replay.play(line)
  expect(replay.result().counts).toEqual({ Nice: 1 })
})

it('says one idle line into a quiet log, and another once something happens', () => {
  const town = at('10:00:00', area('HideoutCanal', 1))
  expect(run([town, at('23:00:00', ': Something happened.')]).said).toBe(1)
  expect(run([
    town, at('10:05:00', ': Something happened.'), at('10:10:00', ': Something happened.'),
  ]).said).toBe(2)
})

it('keeps ticking while messages arrive faster than the ticks', () => {
  const chatter = Array.from({ length: 60 }, (_, i) => {
    const time = new Date(2026, 11, 27, 10, 0, (i + 1) * 10).toTimeString().slice(0, 8)
    return at(time, ': Something happened.')
  })
  expect(run([at('10:00:00', area('HideoutCanal', 1)), ...chatter]).said).toBeGreaterThan(0)
})

it('measures hours of play and the busiest hour', () => {
  const result = run([
    at('10:00:00', area('MapStrand')), at('10:00:01', slain()),
    at('12:00:00', area('MapStrand')), at('12:00:01', slain()), at('12:30:00', slain()),
    at('13:00:00', slain()),
  ])
  expect(result).toMatchObject({ said: 4, hours: 2, busiest: 2 })
})

it('lists boss areas that bosses.txt does not', () => {
  const result = run([
    at('10:00:00', area('MavenBoss')), at('10:00:01', area('ZedBoss')),
    at('10:00:02', area('MapBossArena')), at('10:00:03', area('ZedBoss')),
  ])
  expect(result.unlisted).toEqual(['MapBossArena', 'ZedBoss'])
})

it('reports every trigger in scalpy.md order, and no log text or names', () => {
  const result = run([
    at('10:00:00', area('MapStrand')),
    at('10:00:01', '#Chatterbox: secretchat'),
    at('10:00:02', slain('Privatename')),
    at('10:00:03', slain('Privatename')),
    at('10:00:04', ': Otherperson has joined the area.'),
    at('10:00:05', slain('Otherperson')),
    at('10:00:06', ': Failed to apply item: Secretreason'),
    at('10:00:07', 'Successfully unallocated passive skill id: x1, name: Secretpassive'),
  ])
  const report = formatReport('Path of Exile', content.triggers, result)
  expect(report).not.toMatch(/Chatterbox|secretchat|Privatename|Otherperson|Secretreason|Secretpassive/)
  expect(report.split('\n').map((line) => line.trim().replace(/\s+/g, ' '))).toEqual([
    'Path of Exile',
    'Away back 0',
    'Laugh 1 (face only)',
    'Death 1',
    'Craft 0',
    'Respec 0',
    'Bored 0',
    "Never 0 (the log can't show this)",
    'Lines said 1',
    'Faces only 1',
    '',
    'Hours of play: 1',
    'Lines per hour of play: 1.0',
    'Busiest hour: 1',
    'Unlisted boss areas: none',
  ])
})

it('reads the arguments', () => {
  expect(parseArgs([])).toEqual({ idle: true })
  expect(parseArgs(['a.txt', '--until', '2026/12/27', '--no-idle'])).toEqual({
    path: 'a.txt', until: '2026/12/27', idle: false,
  })
})

it('explains arguments it cannot use', () => {
  expect(parseArgs(['--fast'])).toEqual({ error: expect.stringContaining('--fast') })
  expect(parseArgs(['--until'])).toEqual({ error: expect.stringContaining('--until') })
  expect(parseArgs(['--until', 'today'])).toEqual({ error: expect.stringContaining('YYYY/MM/DD') })
  expect(parseArgs(['a.txt', 'b.txt'])).toEqual({ error: expect.stringContaining('one') })
})
