import { type PoeItem, type PriceEntry, type ScalpelPluginContext, deriveItemVariant } from '@scalpelpoe/plugin-sdk'

export interface Price {
  div: number
  /** For {price}. */
  text: string
}
export interface Prices {
  /** The poe.ninja price of the whole stack. Undefined when there's none, or it takes too long. */
  of(item: PoeItem): Promise<Price | undefined>
  stop(): void
}

const KEEP = 10 * 60_000
/** After this he'd be talking about an item you have already put away. */
const PATIENCE = 2000

export function createPrices(ctx: ScalpelPluginContext): Prices {
  let list: { at: number; entries: Promise<PriceEntry[]> } | undefined
  // Also after a switch to another league. This window doesn't hear about the league itself.
  const stop = ctx.prices.onChange(() => { list = undefined })

  function entries(): Promise<PriceEntry[]> {
    const now = Date.now()
    if (!list || now - list.at > KEEP) {
      const loading = { at: now, entries: ctx.prices.getPrices().then(({ prices }) => prices) }
      list = loading
      loading.entries.then(
        (found) => { if (!found.length && list === loading) list = undefined },
        () => { if (list === loading) list = undefined },
      )
    }
    return list.entries
  }

  return {
    stop,
    async of(item) {
      if (!hasNamePrice(item)) return
      let timer: ReturnType<typeof setTimeout> | undefined
      const tooLate = new Promise<PriceEntry[]>((resolve) => { timer = setTimeout(resolve, PATIENCE, []) })
      const found = await Promise.race([entries().catch(() => []), tooLate])
      clearTimeout(timer)
      return priceOf(item, found, ctx.getPoeVersion())
    },
  }
}

/** Normal, magic and rare gear and viscera are worth what their mods are worth, and an unidentified unique doesn't say what it is. */
const hasNamePrice = (item: PoeItem): boolean =>
  item.identified && item.rarity !== 'Magic' && item.rarity !== 'Rare' && item.itemClass !== 'Viscera' && !isWhite(item)

/** Scalpel calls fragments and scarabs Normal too, which have no item level, and viscera. */
export const isWhite = (item: PoeItem): boolean =>
  item.rarity === 'Normal' && item.itemLevel > 0 && item.itemClass !== 'Viscera'

/** poe.ninja lists each of these under its notable: "Aspect of Carnage", with the variant "Forbidden Flame, Aspect of Carnage". */
const BY_NOTABLE = ['Forbidden Flame', 'Forbidden Flesh']

function priceOf(item: PoeItem, entries: PriceEntry[], version: 1 | 2): Price | undefined {
  const named = (name: string) => entries.filter((entry) => entry.name.toLowerCase() === name.toLowerCase())
  const variant = deriveItemVariant(item)
  let rows = named(item.name)
  if (BY_NOTABLE.includes(item.name)) rows = entries.filter((entry) => entry.variant === `${item.name}, ${variant}`)
  // A unique that isn't listed isn't worth what its base is.
  else if (!rows.length && item.rarity !== 'Unique') rows = named(item.baseType)

  // poe.ninja writes a gem as "21/20c", Scalpel as "21 20c".
  const exact = rows.find((row) => variant !== undefined && row.variant?.replace('/', ' ') === variant)
  // An imbued gem has the name of the plain one. And with nothing to tell the rows apart, the lowest is never too much.
  const row = exact ?? rows.filter((r) => r.ninjaType !== 'ImbuedGem').sort((a, b) => a.chaosValue - b.chaosValue)[0]
  if (row?.divineValue === undefined) return

  const count = Math.max(1, item.stackSize)
  const div = row.divineValue * count
  // Scalpel's chaosValue counts exalted orbs in PoE2.
  const text = div >= 1 ? `${rounded(div)} div` : `${rounded(row.chaosValue * count)} ${version === 2 ? 'exalted' : 'chaos'}`
  return { div, text }
}

const rounded = (n: number) => String(n >= 10 ? Math.round(n) : Math.round(n * 10) / 10)
