import type { PoeItem, PriceEntry } from '@scalpelpoe/plugin-sdk'
import { fakeContext } from './fake-context.ts'
import { createPrices } from './prices.ts'

const variant = vi.hoisted(() => ({ value: undefined as string | undefined }))
vi.mock('@scalpelpoe/plugin-sdk', () => ({ deriveItemVariant: () => variant.value }))
afterEach(() => { variant.value = undefined })

const item = (more: Partial<PoeItem> = {}) => ({
  name: 'Headhunter', baseType: 'Leather Belt', rarity: 'Unique', identified: true, itemLevel: 80, stackSize: 1, ...more,
}) as PoeItem
/** 200 of the small currency to a Divine Orb. */
const entry = (name: string, chaosValue: number, more: Partial<PriceEntry> = {}): PriceEntry =>
  ({ name, category: 'x', chaosValue, divineValue: chaosValue / 200, ...more })

function setup(prices: PriceEntry[]) {
  const host = fakeContext()
  host.mocks.getPrices.mockResolvedValue({ prices, updatedAt: 0 })
  return { ...host, prices: createPrices(host.ctx) }
}
const priceOf = (what: PoeItem, ...prices: PriceEntry[]) => setup(prices).prices.of(what)

it('finds a unique by its name', async () => {
  expect(await priceOf(item(), entry('Leather Belt', 1), entry('headhunter', 4000))).toEqual({ div: 20, text: '20 div' })
})

it('counts the whole stack', async () => {
  const orbs = item({ name: 'Divine Orb', baseType: 'Divine Orb', rarity: 'Currency', itemLevel: 0, stackSize: 15 })
  expect(await priceOf(orbs, entry('Divine Orb', 200))).toEqual({ div: 15, text: '15 div' })
})

it.each([[300, 1, '1.5 div'], [2510, 1, '13 div'], [30, 1, '30 chaos'], [1.25, 1, '1.3 chaos'], [30, 2, '30 exalted']] as const)(
  'writes %d in game %d as %s', async (value, game, text) => {
    const { prices, mocks } = setup([entry('Headhunter', value)])
    mocks.getPoeVersion.mockReturnValue(game)
    expect((await prices.of(item()))?.text).toBe(text)
  })

it('takes the row of this variant, or else the lowest', async () => {
  const rows = [
    entry('Hatred', 5000, { variant: '21/20c', ninjaType: 'SkillGem' }),
    entry('Hatred', 400, { variant: '20/20', ninjaType: 'SkillGem' }),
    entry('Hatred', 200, { variant: 'Disempower', ninjaType: 'ImbuedGem' }),
  ]
  const gem = item({ name: 'Hatred', baseType: 'Hatred', rarity: 'Gem' })
  variant.value = '21 20c'
  expect((await priceOf(gem, ...rows))?.div).toBe(25)
  variant.value = '3'
  expect((await priceOf(gem, ...rows))?.div).toBe(2)
})

it.each<[string, Partial<PoeItem>]>([
  ['a rare', { rarity: 'Rare' }],
  ['a magic item', { rarity: 'Magic' }],
  ['a white item', { rarity: 'Normal' }],
  ['an unidentified unique', { identified: false }],
  ['viscera', { rarity: 'Normal', itemClass: 'Viscera' }],
  ['a unique that is not listed, though its base is', { name: 'Realm Ender' }],
  ['something poe.ninja does not list', { name: 'Goldrim', baseType: 'Leather Cap' }],
])('has no price for %s', async (_, more) => {
  expect(await priceOf(item(more), entry('Headhunter', 4000), entry('Leather Belt', 4000))).toBeUndefined()
})

it('finds a Forbidden Flame by its notable, and never takes the plain one', async () => {
  const jewel = item({ name: 'Forbidden Flame', baseType: 'Crimson Jewel' })
  const rows = [
    entry('Forbidden Flame', 92),
    entry('Aspect of Carnage', 300, { variant: 'Forbidden Flesh, Aspect of Carnage' }),
    entry('Aspect of Carnage', 120_000, { variant: 'Forbidden Flame, Aspect of Carnage' }),
  ]
  variant.value = 'Aspect of Carnage'
  expect((await priceOf(jewel, ...rows))?.text).toBe('600 div')
  variant.value = 'Unstable Power'
  expect(await priceOf(jewel, ...rows)).toBeUndefined()
})

it('has a price for a scarab, which is Normal too', async () => {
  const scarab = item({ name: 'A Scarab', baseType: 'A Scarab', rarity: 'Normal', itemLevel: 0 })
  expect((await priceOf(scarab, entry('A Scarab', 400)))?.div).toBe(2)
})

describe('the list', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('is kept for ten minutes, or until Scalpel has new prices', async () => {
    const { prices, mocks, changePrices, priceHandlers } = setup([entry('Headhunter', 4000)])
    await prices.of(item())
    await prices.of(item())
    expect(mocks.getPrices).toHaveBeenCalledTimes(1)
    changePrices()
    await prices.of(item())
    expect(mocks.getPrices).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(600_001)
    await prices.of(item())
    expect(mocks.getPrices).toHaveBeenCalledTimes(3)
    prices.stop()
    expect(priceHandlers.size).toBe(0)
  })

  it('is asked for again after it failed or was empty', async () => {
    const { prices, mocks } = setup([entry('Headhunter', 4000)])
    mocks.getPrices.mockRejectedValueOnce(new Error('no')).mockResolvedValueOnce({ prices: [], updatedAt: 0 })
    expect(await prices.of(item())).toBeUndefined()
    expect(await prices.of(item())).toBeUndefined()
    expect((await prices.of(item()))?.div).toBe(20)
  })

  it('is not waited for longer than two seconds', async () => {
    const { prices, mocks } = setup([])
    mocks.getPrices.mockReturnValue(new Promise(() => {}))
    const price = prices.of(item())
    await vi.advanceTimersByTimeAsync(2000)
    expect(await price).toBeUndefined()
  })
})
