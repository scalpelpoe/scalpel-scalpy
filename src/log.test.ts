import { isLaunch, lineTime, parseLine } from './log.ts'

const msg = (s: string) => parseLine(`2026/12/27 10:00:00 123456 abc [INFO Client 9999] ${s}`)

it.each([
  ['Generating level 68 area "MapWorldsStrand" with seed 12345', { kind: 'area', level: 68, id: 'MapWorldsStrand', seed: '12345' }],
  [': Testchar has been slain.', { kind: 'slain', name: 'Testchar' }],
  [': Testchar has committed suicide.', { kind: 'suicide', name: 'Testchar' }],
  [': Testchar (Witch) is now level 42', { kind: 'level', name: 'Testchar', level: 42 }],
  [': Palchar has joined the area.', { kind: 'joined', name: 'Palchar' }],
  [': Failed to apply item: Item has no space for more mods.', { kind: 'craftFail', reason: 'Item has no space for more mods.' }],
  [': Item on cursor destroyed.', { kind: 'destroyed' }],
  ['Successfully unallocated passive skill id: life12, name: Thick Skin', { kind: 'respec', passive: 'Thick Skin' }],
  [': Trade accepted.', { kind: 'trade' }],
  [': AFK mode is now ON. Autoreply "brb"', { kind: 'afkOn' }],
  [': AFK mode is now OFF', { kind: 'afkOff' }],
  ['Abnormal disconnect: An unexpected disconnection occurred.', { kind: 'disconnect', reason: 'An unexpected disconnection occurred.' }],
  ['[WINDOW] Gained focus', { kind: 'focus' }],
  ['[WINDOW] Lost focus', { kind: 'blur' }],
])('reads %s', (text, event) => expect(msg(text)).toEqual({ ...event, text }))

it.each([
  '#Bob: : Bob has been slain.',
  '@From Bob: Trade accepted.',
  'Bob: : Bob has been slain.',
  '%Bob: AFK mode is now ON',
])('ignores chat: %s', (s) => expect(msg(s)).toBeNull())

it.each(['Some Npc: Watch your step, exile.', '[SHADER] Delay: OFF'])(
  'ignores noise: %s', (s) => expect(msg(s)).toBeNull())

it('ignores a line without a header', () => {
  expect(parseLine(': Testchar has been slain.')).toBeNull()
  expect(parseLine('')).toBeNull()
})

it('reads zone lines, which are DEBUG', () => {
  expect(parseLine('2026/12/27 10:00:00 1 a [DEBUG Client 9] Generating level 83 area "MavenBoss" with seed 77'))
    .toMatchObject({ kind: 'area', level: 83, id: 'MavenBoss', seed: '77' })
})

it('drops a trailing carriage return', () => {
  expect(msg(': Trade accepted.\r')).toMatchObject({ kind: 'trade' })
})

it('keeps other game messages', () =>
  expect(msg(': This chest is locked.')).toMatchObject({ kind: 'other', text: ': This chest is locked.' }))

it("reads the line's own time as local time", () => {
  expect(lineTime('2026/12/27 10:01:02 1 a [INFO Client 9] : Trade accepted.'))
    .toBe(new Date(2026, 11, 27, 10, 1, 2).getTime())
  expect(lineTime('no time here')).toBeNull()
})

it('knows a launch by its whole line, and gives no event for it', () => {
  const launch = '2026/12/27 10:00:00 ***** LOG FILE OPENING *****'
  expect(isLaunch(launch)).toBe(true)
  expect(isLaunch(`${launch}\r`)).toBe(true)
  expect(parseLine(launch)).toBeNull()
  for (const line of [`2026/12/27 10:00:00 1 a [INFO Client 9] #Someone: ${launch}`, `${launch} hi`, ` ${launch}`, launch.slice(20)]) {
    expect(isLaunch(line)).toBe(false)
  }
})
