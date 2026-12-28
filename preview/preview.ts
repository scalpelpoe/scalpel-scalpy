import type { Mood } from '../src/content.ts'
import { createPuppet } from '../src/draw.ts'

const MOODS: Mood[] = ['idle', 'tip', 'smug', 'laugh', 'shock', 'sad', 'cross', 'bored']

function show(parent: HTMLElement): (mood: Mood) => void {
  const canvas = document.createElement('canvas'), name = document.createElement('span')
  parent.append(canvas, name)
  const puppet = createPuppet(canvas)
  puppet.start()
  return (mood) => {
    puppet.setMood(mood)
    name.textContent = mood
  }
}

for (const mood of MOODS) {
  const figure = document.createElement('figure')
  document.querySelector('#moods')!.append(figure)
  show(figure)(mood)
}

const big = document.querySelector<HTMLButtonElement>('#big')!
const setBigMood = show(big)
let shown = 0
setBigMood(MOODS[shown])
big.addEventListener('click', () => {
  shown = (shown + 1) % MOODS.length
  setBigMood(MOODS[shown])
})
