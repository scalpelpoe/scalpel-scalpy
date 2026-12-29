import { readFileSync } from 'node:fs'
import { parseContent } from './content.ts'

const problems = (triggers: string) => parseContent(`# Triggers\n${triggers}`).problems
/** The first line of the body is line 3. */
const inTrigger = (body: string) => problems(`## T\n${body}`)

it('finds nothing in the starter file', () => {
  expect(parseContent(readFileSync('scalpy.md', 'utf8')).problems).toEqual([])
})

describe('words', () => {
  it.each([
    ['death', '{level}', '{level} only works with "when: level up".'],
    ['death', '{reason}', '{reason} only works with "when: failed craft" or "when: disconnect".'],
    ['item destroyed', '{passive}', '{passive} only works with "when: passive removed".'],
    ['level up', '{streak}', '{streak} only works with "when: death" or "when: suicide".'],
    ['poke', '{ Map  Deaths }', '{map deaths} only works with "when: death" or "when: suicide".'],
    ['idle in town', '{boss}', '{boss} doesn\'t work with "when: idle in town".'],
    ['poke', '{boss}', '{boss} doesn\'t work with "when: poke".'],
    ['filter changed', '{price}', '{price} only works with "when: item checked".'],
  ])('with %s, not %s', (when, word, text) => {
    expect(inTrigger(`when: ${when}\n- Hm.\n- So ${word}, ${word}.`)).toEqual([{ line: 5, text }])
  })

  it.each([
    ['level up', '{level} {boss}'],
    ['failed craft', '{reason} {boss}'],
    ['disconnect', '{reason} {boss}'],
    ['passive removed', '{passive} {boss}'],
    ['death', '{streak} {map deaths} {boss}'],
    ['suicide', '{streak} {map deaths} {boss}'],
    ['enter area', '{boss}'],
    ['item checked', '{price} {boss}'],
    ['somebody else died', '{boss}'],
  ])('with %s, %s', (when, words) => {
    expect(inTrigger(`when: ${when}\nagain: ${words}\n- ${words}\n  button: ${words}\n  reply: ${words}`)).toEqual([])
  })

  it('looks in buttons, replies and the again label, wherever "when:" is', () => {
    const found = inTrigger('again: {level}\nwhen: death\n- x\n  button: {level}\n  reply: {level}')
    expect(found.map((p) => p.line)).toEqual([3, 6, 7])
  })

  it('takes any word in a trigger with only a log', () => {
    expect(inTrigger('log: chest\n- {level} {boss} {streak}')).toEqual([])
  })

  it.each(['when: level up', 'when: poke', 'log: chest'])('knows only the words of a death on death, with %s', (start) => {
    const body = (word: string) => `${start}\n- x\n  button: Ok\n  on death: So ${word}.`
    for (const word of ['{boss}', '{streak}', '{map deaths}']) expect(inTrigger(body(word))).toEqual([])
    expect(inTrigger(body('{level}'))).toEqual([
      { line: 6, text: '{level} doesn\'t work in an "on death:". Only {boss}, {streak} and {map deaths} do.' },
    ])
  })

  it('leaves a word he does not know to the parser', () => {
    expect(inTrigger('when: poke\n- {bos}\n  button: Ok\n  on death: {bos}')).toHaveLength(2)
  })
})

describe('conditions', () => {
  it.each([
    ['level up', 'deaths in map: 3', '"deaths in map:" only works with "when: death" or "when: suicide".'],
    ['poke', 'deaths in a row: 3+', '"deaths in a row:" only works with "when: death" or "when: suicide".'],
    ['idle in town', 'away: 1m to 2m', '"away:" only works with "when: back from afk".'],
    ['death', 'idle: 0', '"idle:" only works with "when: idle in town".'],
    ['poke', 'after level up: 2m', '"after level up:" doesn\'t work with "when: poke".'],
    ['poke', 'after entering: 0', '"after entering:" doesn\'t work with "when: poke".'],
    ['poke', 'first visit: yes', '"first visit:" doesn\'t work with "when: poke".'],
    ['poke', 'log: chest', '"log:" doesn\'t work with "when: poke".'],
    ['idle in town', 'log: chest', '"log:" doesn\'t work with "when: idle in town".'],
    ['game started', 'log: chest', '"log:" doesn\'t work with "when: game started".'],
    ['item checked', 'log: chest', '"log:" doesn\'t work with "when: item checked".'],
    ['filter changed', 'log: chest', '"log:" doesn\'t work with "when: filter changed".'],
    ['somebody else died', 'log: slain', '"log:" doesn\'t work with "when: somebody else died".'],
    ['somebody else died', 'deaths in a row: 3', '"deaths in a row:" only works with "when: death" or "when: suicide".'],
    ['filter changed', 'price: over 1 div', '"price:" only works with "when: item checked".'],
    ['death', 'item: Mirror of Kalandra', '"item:" only works with "when: item checked".'],
    ['death', 'rarity: rare', '"rarity:" only works with "when: item checked".'],
    ['filter changed', 'moved: down', '"moved:" only works with "when: tier changed".'],
    ['no item found', 'log: x', '"log:" doesn\'t work with "when: no item found".'],
    ['death', 'every: 1m to 2m', '"every:" only works with "when: randomly".'],
    ['death', 'after: 69s', '"after:" only works with "when: time in map" or "when: time in hideout".'],
    ['time in hideout', 'log: x\nafter: 10m', '"log:" doesn\'t work with "when: time in hideout".'],
    ['time in map', 'log: x\nafter: 69s', '"log:" doesn\'t work with "when: time in map".'],
    ['randomly', 'chance: 25%\nevery: 1m to 2m', '"chance:" doesn\'t work with "when: randomly".'],
    ['idle in town', 'chance: 25%', '"chance:" doesn\'t work with "when: idle in town".'],
    ['death', 'identified: no', '"identified:" only works with "when: item checked".'],
    ['death', 'identified: yes', '"identified:" only works with "when: item checked".'],
  ])('with %s, not %s', (when, condition, text) => {
    expect(inTrigger(`${condition}\nwhen: ${when}\n- x`)).toEqual([{ line: 3, text }])
  })

  it.each([
    ['death', 'deaths in map: 3\ndeaths in a row: 3\nafter level up: 2m\nafter entering: 2m\nfirst visit: yes\nlog: slain'],
    ['suicide', 'deaths in map: 3\ndeaths in a row: 3'],
    ['back from afk', 'away: 1m to 2m\nlog: AFK'],
    ['idle in town', 'idle: 1m\nafter level up: 1h\nafter entering: 1h\nfirst visit: yes'],
    ['poke', 'first visit: no\ntimes: 3 in 30s\nwhere: town'],
    ['item checked', 'item: Mirror of Kalandra\nrarity: normal\nidentified: no\nprice: over 1 div\nwhere: town\ntimes: 3 in 5m'],
  ])('with %s, %j', (when, conditions) => {
    expect(inTrigger(`when: ${when}\n${conditions}\n- x`)).toEqual([])
  })

  it('needs an "every:" for a random one, and nothing that counts events', () => {
    expect(inTrigger('when: randomly\n- x')).toEqual([
      { line: 3, text: '"when: randomly" needs an "every:", such as "every: 20m to 60m".' },
    ])
    expect(inTrigger('when: randomly\nevery: 1m to 2m\ntimes: 2 in 5m\n- x')).toEqual([
      { line: 5, text: '"times:" doesn\'t work with "when: randomly".' },
    ])
    expect(inTrigger('when: randomly\nevery: 1m to 2m\nlog: x\n- x')).toEqual([
      { line: 5, text: '"log:" doesn\'t work with "when: randomly".' },
    ])
  })

  it('needs a time for time in map, and a place where it counts', () => {
    expect(inTrigger('when: time in map\n- x')).toEqual([
      { line: 3, text: '"when: time in map" needs an "after:", such as "after: 69s".' },
    ])
    expect(inTrigger('when: time in map\nafter: 69s\nwhere: hideout\n- x')).toEqual([
      { line: 5, text: '"where: hideout" doesn\'t work with "when: time in map".' },
    ])
    expect(inTrigger('when: time in map\nafter: 69s\nwhere: boss\nchance: 1 in 4\nfirst visit: yes\n- {boss}')).toEqual([])
  })

  it('needs a time for time in hideout, and no other place', () => {
    expect(inTrigger('when: time in hideout\n- x')).toEqual([
      { line: 3, text: '"when: time in hideout" needs an "after:", such as "after: 10m".' },
    ])
    expect(inTrigger('when: time in hideout\nafter: 10m\nwhere: map\n- x')).toEqual([
      { line: 5, text: '"where: map" doesn\'t work with "when: time in hideout".' },
    ])
    expect(inTrigger('when: time in hideout\nafter: 10m\n- {boss}')).toEqual([
      { line: 5, text: '{boss} doesn\'t work with "when: time in hideout".' },
    ])
    expect(inTrigger('when: time in hideout\nafter: 10m\nwhere: hideout\nchance: 50%\n- x')).toEqual([])
  })

  it('lets other times, and anything after a chance, stand below', () => {
    expect(inTrigger('when: time in map\nafter: 69s\n- x\n## B\nwhen: time in map\nafter: 10m\n- y')).toEqual([])
    expect(inTrigger('when: death\nchance: 25%\n- x\n## B\nwhen: death\n- y')).toEqual([])
    expect(inTrigger('when: death\n- x\n## B\nwhen: death\nchance: 25%\n- y')).toHaveLength(1)
    expect(inTrigger('when: time in map\nafter: 69s\n- x\n## B\nwhen: time in map\nafter: 69s\n- y')).toHaveLength(1)
  })

  it('lets random ones for the same place stand next to each other', () => {
    expect(inTrigger('when: randomly\nevery: 1m to 2m\n- x\n## B\nwhen: randomly\nevery: 1h to 2h\n- y')).toEqual([])
  })

  it('knows that no game message has an item', () => {
    expect(inTrigger('log: chest\nidentified: no\n- x')).toEqual([
      { line: 4, text: '"identified:" only works with "when: item checked".' }])
    expect(inTrigger('log: chest\n- {price}')).toEqual([{ line: 4, text: '{price} only works with "when: item checked".' }])
  })

  it('takes any other condition in a trigger with only a log', () => {
    expect(inTrigger('log: chest\nidle: 1m\naway: 1m to 2m\ndeaths in map: 3\n- x')).toEqual([])
  })
})

describe('a trigger he never gets to', () => {
  const pair = (first: string, second: string) => problems(`## First\n${first}\n\n## Second\n${second}`)
  const lineOfSecond = (first: string) => 4 + first.split('\n').length
  const never = (first: string, second: string) =>
    expect(pair(first, second), `${first} / ${second}`).toEqual([{
      line: lineOfSecond(first),
      text: expect.stringMatching(/^He never gets to this trigger, because "First" on line 2 always fits first\. /),
    }])
  const fine = (first: string, second: string) => expect(pair(first, second), `${first} / ${second}`).toEqual([])

  it('says what to do about it', () => {
    expect(pair('when: death', 'when: death\nwhere: boss')[0].text).toBe(
      'He never gets to this trigger, because "First" on line 2 always fits first. Move this one above it.')
    expect(pair('when: death', 'when: death')[0].text).toBe(
      'He never gets to this trigger, because "First" on line 2 always fits first. ' +
      'Put their lines together, or narrow the first one down.')
  })

  it.each([
    ['when: death\nwhere: map', 'when: death\nwhere: boss'],
    ['when: death\nfirst visit: yes', 'when: death\nfirst visit: yes\nwhere: map'],
    ['log: Chest', 'log: this chest is locked'],
    ['log: slain', 'when: death\nlog: has been slain'],
    ['when: death\ndeaths in map: 3+', 'when: death\ndeaths in map: 5'],
    ['when: death\ndeaths in map: 3+', 'when: death\ndeaths in map: 4, 6+'],
    ['when: death\ndeaths in a row: 3, 5, 8', 'when: death\ndeaths in a row: 5, 3'],
    ['when: death\ndeaths in a row: 3, 4, 5+', 'when: death\ndeaths in a row: 3+'],
    ['when: idle in town\nidle: 2m', 'when: idle in town\nidle: 8m'],
    ['when: death\nafter level up: 2m', 'when: death\nafter level up: 1m'],
    ['when: death\nafter entering: 20s', 'when: death\nafter entering: 20s\nwhere: boss'],
    ['when: back from afk\naway: 10m to 4h', 'when: back from afk\naway: 10m to 2h'],
    ['when: death\ncooldown: 20m', 'when: death\nalways: yes'],
    ['when: death', 'when: death\ntimes: 3 in 30s'],
    ['when: death\ntimes: 3 in 5m', 'when: death\ntimes: 5 in 30s'],
    ['when: item checked', 'when: item checked\nitem: Mirror of Kalandra'],
    ['when: item checked\nitem: mirror of kalandra', 'when: item checked\nitem: Mirror of Kalandra\nidentified: yes'],
    ['when: item checked\nprice: over 1 div', 'when: item checked\nprice: over 5 div'],
    ['when: item checked\nprice: under 5 div', 'when: item checked\nprice: under 1 div'],
  ])('%j hides %j', never)

  it.each([
    ['when: death', 'when: suicide'],
    ['when: death', 'log: slain'],
    ['when: death\ntimes: 3 in 30s\ncooldown: 20m', 'when: death\nalways: yes'],
    ['when: death\ntimes: 5 in 30s', 'when: death\ntimes: 3 in 30s'],
    ['when: death\ntimes: 3 in 30s', 'when: death\ntimes: 3 in 5m'],
    ['when: item checked\nitem: Mirror of Kalandra', 'when: item checked\nprice: over 1 div'],
    ['when: item checked\nprice: over 5 div', 'when: item checked\nprice: over 1 div'],
    ['when: item checked\nprice: over 1 div', 'when: item checked\nprice: under 5 div'],
    ['when: item checked\nidentified: no', 'when: item checked\nidentified: yes'],
    ['when: tier changed\nmoved: up', 'when: tier changed\nmoved: down'],
    ['when: item checked\nrarity: normal', 'when: item checked\nrarity: rare'],
    ['log: slain', 'when: death'],
    ['log: this chest is locked', 'log: chest'],
    ['when: death\nwhere: boss', 'when: death\nwhere: map'],
    ['when: death\nwhere: boss', 'when: death'],
    ['when: death\nfirst visit: yes', 'when: death'],
    ['when: death\ndeaths in map: 3', 'when: death\ndeaths in map: 3+'],
    ['when: death\ndeaths in map: 3, 5', 'when: death\ndeaths in map: 3, 4'],
    ['when: death\ndeaths in a row: 3, 5+', 'when: death\ndeaths in a row: 3+'],
    ['when: death\ndeaths in a row: 3+', 'when: death\ndeaths in map: 3+'],
    ['when: idle in town\nidle: 8m', 'when: idle in town\nidle: 2m'],
    ['when: idle in town\nidle: 0', 'when: idle in town'],
    ['when: death\nafter level up: 1m', 'when: death\nafter level up: 2m'],
    ['when: death\nafter entering: 20s', 'when: death'],
    ['when: back from afk\naway: 10m to 2h', 'when: back from afk\naway: 10m to 4h'],
    ['when: back from afk\naway: 10m to 4h', 'when: back from afk\naway: 5m to 2h'],
    ['when: death\noff: yes', 'when: death'],
    ['when: death', 'when: death\noff: yes'],
  ])('%j leaves room for %j', fine)

  it('names the first one in the way, and looks past the ones between', () => {
    const found = problems('## A\nwhen: poke\n## B\nwhen: death\n## C\nwhen: death\nwhere: map\n## D\nwhen: death\nwhere: boss')
    expect(found.map((p) => [p.line, p.text.match(/"(.)" on line (\d+)/)?.slice(1)])).toEqual([[6, ['B', '4']], [9, ['B', '4']]])
  })

  it.each([
    'where: cave', 'wheer: boss', 'where boss', 'where:', '- where: boss', '- x\nwhere: boss', 'deaths in map: three',
  ])('blames no trigger whose settings are in doubt: %j', (bad) => {
    expect(pair(`when: death\n${bad}`, 'when: death')).toHaveLength(1)
  })

  it('still blames one with a mistake in a line he says', () => {
    expect(pair('when: death\n- {bos}', 'when: death').map((p) => p.line)).toEqual([4, 6])
  })
})
