import source from '../scalpy.md?raw'
import { type Button, type Count, type Line, type Mood, type Trigger, type When, parseContent } from '../src/content.ts'
import { type Talk, fill } from '../src/director.ts'
import { createPuppet } from '../src/draw.ts'
import { type Clickable, createStage } from '../src/stage.ts'

const MOODS: Mood[] = ['idle', 'tip', 'smug', 'laugh', 'shock', 'sad', 'cross', 'bored']
const SAMPLES = {
  boss: 'the Maven', level: '92', reason: 'Target is corrupted.',
  passive: 'Resolute Technique', 'map deaths': '3', streak: '5', price: '12 div',
}
const SAMPLE_NAME = 'Stabby_McStabface'
const SAVED = 'scalpy-preview'

const { settings, triggers, fixed, problems } = parseContent(source)

const find = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

function create<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = text
  return element
}

// ---------- Rules in plain words ----------

const EVENTS: Record<When, string> = {
  death: 'When you die',
  suicide: 'When you kill yourself',
  'level up': 'When you level up',
  'enter area': 'When you enter an area',
  'failed craft': 'When a craft fails',
  'item destroyed': 'When you destroy an item',
  'passive removed': 'When you remove a passive',
  'trade accepted': 'When a trade goes through',
  'back from afk': 'When you come back from AFK',
  disconnect: 'When you get disconnected',
  'idle in town': 'When you stand still in town',
  poke: 'When you click him',
  'game started': 'When the game starts and you\'re in',
  'item checked': 'When you check an item in Scalpel',
  'filter changed': 'When your filter changes',
  'somebody else died': 'When somebody else dies',
  'tier changed': 'When you move an item to another tier',
  'no item found': 'When you press a Scalpel hotkey with no item under your cursor',
  'trade rate limit': 'When the trade site tells Scalpel to wait',
  'live search hit': 'When a live search finds something',
  randomly: 'At a random moment',
  'time in map': 'When you\'ve stayed alive in a map',
  'time in hideout': 'When you\'ve been in your hideout',
  'scalpel updated': 'When you\'re in the game for the first time since a Scalpel update',
}
const PLACES = { town: 'a town', hideout: 'a hideout', map: 'a map', boss: 'a boss arena' }

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`

function duration(ms: number): string {
  const seconds = ms / 1000
  if (seconds < 60) return plural(seconds, 'second')
  const parts = [[Math.floor(seconds / 3600), 'hour'], [Math.floor(seconds / 60) % 60, 'minute'], [seconds % 60, 'second']] as const
  return parts.filter(([n]) => n).map(([n, unit]) => plural(n, unit)).join(' ')
}

function ordinal(n: number): string {
  const teen = n % 100 > 10 && n % 100 < 14
  return `${n}${(!teen && { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10]) || 'th'}`
}

const nthTime = (counts: Count[]) =>
  `for the ${counts.map(({ n, orMore }) => ordinal(n) + (orMore ? ' or later' : '')).join(', ').replace(/, ([^,]*)$/, ' or $1')} time`

function whenItFires(t: Trigger): string {
  if (!t.when && !t.log) return 'Nothing sets this off yet.'
  const entering = t.when === 'enter area', staying = t.when === 'time in map'
  const said = t.log && `the game says "${t.log}"`
  return [
    !t.when ? `When ${said}` : entering && t.where ? `When you enter ${PLACES[t.where]}`
      : staying && t.where ? `When you've stayed alive in ${PLACES[t.where]}` : EVENTS[t.when],
    t.after !== undefined && `for ${duration(t.after)}`,
    t.where && !entering && !staying && `in ${PLACES[t.where]}`,
    t.firstVisit && (entering ? 'for the first time' : 'on your first visit'),
    t.deathsInMap && `${nthTime(t.deathsInMap)} in one map`,
    t.deathsInARow && `${nthTime(t.deathsInARow)} in a row`,
    t.afterLevelUp !== undefined && `within ${duration(t.afterLevelUp)} of levelling up`,
    t.afterEntering !== undefined && `within ${duration(t.afterEntering)} of entering an area`,
    t.away && `after ${duration(t.away.min)} to ${duration(t.away.max)} away`,
    t.item && `and it's ${t.item}`,
    t.rarity && `and it's ${t.rarity}`,
    t.identified !== undefined && `and it's ${t.identified ? 'identified' : 'unidentified'}`,
    t.price && `and it's worth ${t.price.over ? 'over' : 'under'} ${t.price.div} div`,
    t.moved && `and it goes ${t.moved}`,
    t.every && `after ${duration(t.every.min)} to ${duration(t.every.max)} there`,
    t.idle !== undefined && `for ${duration(t.idle)}`,
    t.times && `${plural(t.times.n, 'time')} in ${duration(t.times.within)}`,
    t.when && said && `and ${said}`,
    t.chance !== undefined && `(a ${Math.round(t.chance * 1000) / 10}% chance)`,
  ].filter(Boolean).join(' ') + '.'
}

const howItFeels = (t: Trigger) => [
  `Mood: ${t.mood}`,
  t.cooldown ? `Cooldown: ${duration(t.cooldown)}` : 'No cooldown',
  t.always && 'Ignores the gap between lines',
  t.comebacks && 'Uses a saved "on death" line first',
  t.again && `Adds a button: ${t.again}`,
].filter(Boolean).join(' · ')

// ---------- Him ----------

interface Saved {
  place: Clickable
  selected: string | null
  scroll: number
  position: { x: number; y: number } | null
}
const saved: Saved = {
  place: 'all', selected: null, scroll: 0, position: null,
  ...JSON.parse(sessionStorage.getItem(SAVED) ?? '{}'),
}

const list = find('list'), stageRoot = find('stage'), back = find('back')
const note = (text: string) => { find('note').textContent = text }
note('Click a line on the left.')
const filled = (text: string) => fill(text, SAMPLES) ?? text
const pickOther = (lines: Line[], last: Line | undefined) => {
  const others = lines.filter((line) => line !== last)
  return others[Math.floor(Math.random() * others.length)] as Line | undefined
}

let talk: Talk = 'normal'
/** What he said last, for his buttons and for "again". */
let current: { trigger: Trigger; line?: Line } | undefined

const stage = createStage(stageRoot, {
  settings, fixed,
  position: saved.position,
  talk: () => talk,
  setRegion() {},
  onButton(button) {
    note(button.onDeath === undefined ? ''
      : `Saved for ${duration(settings.comebackWithin)}. If you die before then, he says: "${filled(button.onDeath)}"`)
    if (button.reply !== undefined) stage.reply(button.reply, current?.trigger.mood ?? 'idle')
  },
  onAgain() {
    if (!current) return
    const { trigger, line } = current
    const other = pickOther(trigger.lines, line)
    if (other) select(keyOf(trigger, other))
    else note('This trigger has no other line.')
  },
  onPoke() {
    const trigger = triggers.find((t) => t.when === 'poke' && !t.off)
    if (!trigger) return note('No trigger has "when: poke", so he says nothing.')
    say(trigger, pickOther(trigger.lines, current?.line) ?? trigger.lines[0])
  },
  onLeave() {
    showHim(false)
    back.focus()
    note('In the game, he stays away until you start it again or press his hotkey.')
  },
  onTalk(next) {
    talk = next
    note(`Picked: ${fixed[`talk ${next}`]}. Only the game uses this.`)
  },
  onForgetNames: () => note('In the game, he would now forget your characters.'),
  onMove(position) { saved.position = position },
})

function showHim(visible: boolean): void {
  stageRoot.hidden = !visible
  back.hidden = visible
}
back.addEventListener('click', () => {
  showHim(true)
  note('')
})

function say(trigger: Trigger, line?: Line): void {
  current = { trigger, line }
  showHim(true)
  note(line ? '' : `${trigger.name}: he just makes the face.`)
  stage.say({
    trigger: trigger.name,
    mood: trigger.mood,
    text: line ? filled(line.text) : null,
    buttons: line ? line.buttons.map(fillButton) : [],
    ...(line && trigger.again !== undefined && { again: filled(trigger.again) }),
  })
}

const fillButton = ({ label, reply, onDeath }: Button): Button => ({
  label: filled(label),
  ...(reply !== undefined && { reply: filled(reply) }),
  ...(onDeath !== undefined && { onDeath }),
})

function sayOnDeath(text: string): void {
  const trigger = triggers.find((t) => t.comebacks && !t.off)
  showHim(true)
  note(trigger ? '' : 'No trigger has "comebacks: yes", so he never gets to say this.')
  current = undefined
  stage.say({ trigger: '', mood: trigger?.mood ?? 'laugh', text: filled(text), buttons: [] })
}

function askName(): void {
  showHim(true)
  note('He asks this the first time he sees a new name die.')
  stage.ask(SAMPLE_NAME, (isMe) => note(isMe
    ? 'In the game, he would remember the name and make his joke.'
    : 'In the game, he would ignore that name until you start it again.'))
}

// ---------- The list ----------

/** Everything in the list that can be played, by a key that still fits after most edits. */
const plays = new Map<string, { button: HTMLButtonElement; run(): void }>()
const nameOf = (trigger: Trigger) =>
  triggers.find(({ name }) => name === trigger.name) === trigger ? trigger.name : `#${triggers.indexOf(trigger)}`
const keyOf = (trigger: Trigger, line?: Line, button?: Button) =>
  [nameOf(trigger), line && trigger.lines.indexOf(line), button && line?.buttons.indexOf(button)].join('/')

function playButton(key: string, text: string, run: () => void): HTMLButtonElement {
  const button = create('button', 'play', text)
  button.type = 'button'
  button.addEventListener('click', () => select(key))
  plays.set(key, { button, run })
  return button
}

function select(key: string): void {
  const play = plays.get(key)
  if (!play) return
  if (saved.selected !== null) plays.get(saved.selected)?.button.removeAttribute('aria-current')
  saved.selected = key
  play.button.setAttribute('aria-current', 'true')
  play.button.scrollIntoView({ block: 'nearest' })
  play.run()
}

function lineItem(trigger: Trigger, line: Line): HTMLLIElement {
  const item = create('li')
  item.append(playButton(keyOf(trigger, line), line.text, () => say(trigger, line)))
  for (const button of line.buttons) {
    const { label, reply, onDeath } = button
    const extra = create('div', 'extra')
    extra.append('Button: ', create('strong', '', label), '.')
    if (reply !== undefined) extra.append(` He replies: ${reply}`)
    if (onDeath !== undefined) {
      extra.append(' On death:', playButton(keyOf(trigger, line, button), onDeath, () => sayOnDeath(onDeath)))
    }
    if (reply === undefined && onDeath === undefined) extra.append(' Just closes the balloon.')
    item.append(extra)
  }
  return item
}

function section(name: string, ...rules: string[]): { element: HTMLElement; title: HTMLElement; lines: HTMLUListElement } {
  const element = create('section', 'trigger'), title = create('h2', '', name), lines = create('ul', 'lines')
  element.append(title, ...rules.map((rule) => create('p', 'rules', rule)), lines)
  list.append(element)
  return { element, title, lines }
}

for (const trigger of triggers) {
  const { element, title, lines } = section(trigger.name || '(no name)', whenItFires(trigger), howItFeels(trigger))
  if (trigger.off) {
    element.classList.add('off')
    title.append(create('span', 'tag', 'off'))
  }
  lines.append(...trigger.lines.map((line) => lineItem(trigger, line)))
  if (!trigger.lines.length) {
    const item = create('li')
    item.append(playButton(keyOf(trigger), 'Just makes the face', () => say(trigger)))
    lines.append(item)
  }
}
{
  const { lines } = section('His question', 'When a character he doesn\'t know dies.')
  const item = create('li')
  item.append(playButton('question', fixed['ask name'], askName))
  lines.append(item)
}

// ---------- Problems, places and moods ----------

find('problems').hidden = !problems.length
find('problems').append(...problems.map(({ line, text }) => create('li', '', `line ${line}: ${text}`)))

const PLACE_BUTTONS: { place: Clickable; name: string; rule: string }[] = [
  { place: 'all', name: 'Town', rule: 'His buttons work. You can poke him, drag him, and right-click him for his settings.' },
  { place: 'none', name: 'Map', rule: `No buttons, and clicks go through him. A balloon closes after ${duration(settings.balloon)}.` },
  { place: 'balloon', name: 'Just died', rule: `Only the balloon can be clicked. It closes after ${duration(settings.deathButtons)}.` },
]
const placeButtons = PLACE_BUTTONS.map(({ place, name, rule }) => {
  const button = create('button', 'key', name)
  button.type = 'button'
  const choose = () => {
    saved.place = place
    for (const other of placeButtons) other.button.setAttribute('aria-pressed', String(other.button === button))
    find('rule').textContent = rule
    stage.setClickable(place)
  }
  button.addEventListener('click', choose)
  return { place, button, choose }
})
find('places').append(...placeButtons.map(({ button }) => button))
placeButtons.find(({ place }) => place === saved.place)?.choose()

for (const mood of MOODS) {
  const button = create('button', 'mood'), canvas = create('canvas')
  button.type = 'button'
  button.append(canvas, mood)
  button.addEventListener('click', () => {
    current = undefined
    showHim(true)
    note('')
    stage.say({ trigger: '', mood, text: null, buttons: [] })
  })
  find('moods').append(button)
  const puppet = createPuppet(canvas)
  puppet.setMood(mood)
  puppet.start()
}

// ---------- After a reload ----------

if (saved.selected !== null) select(saved.selected)
list.scrollTop = saved.scroll
addEventListener('pagehide', () => {
  sessionStorage.setItem(SAVED, JSON.stringify({ ...saved, scroll: list.scrollTop } satisfies Saved))
})
