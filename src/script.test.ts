import { fakeContext } from './fake-context.ts'
import { loadScript } from './script.ts'

const says = (line: string) => `# Triggers\n## One\nwhen: poke\n- ${line}\n`
vi.mock('../scalpy.md?raw', () => ({ default: '# Triggers\n## One\nwhen: poke\n- Built in.\n' }))
vi.mock('../bosses.txt?raw', () => ({ default: 'BossRoom: the built-in Boss' }))
vi.mock('../manifest.json', () => ({ version: '1.0.1' }))

type Host = ReturnType<typeof fakeContext>
const BOSSES = 'BossRoom: the new Boss'
const kept = (line: string, version = '1.0.1') => ({ script: says(line), bosses: 'BossRoom: the kept Boss', version })

let stopping: AbortController
beforeEach(() => {
  stopping = new AbortController()
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

function online(host: Host, script: string, { bosses = BOSSES, status = 200, delay = 0 } = {}) {
  host.mocks.fetch.mockImplementation(async (url) => {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
    return new Response(url.endsWith('/scalpy.md') ? script : bosses, { status })
  })
}
async function load(host: Host) {
  let found: { line: string; boss?: string } | undefined
  void loadScript(host.ctx, stopping.signal).then(({ content, bosses }) => {
    found = { line: content.triggers[0].lines[0].text, boss: bosses.get('bossroom') }
  })
  const now = async () => {
    await vi.advanceTimersByTimeAsync(0)
    return found
  }
  return { now }
}

it('uses the files on GitHub, and keeps them', async () => {
  const host = fakeContext({ script: kept('Kept.') })
  online(host, says('New.'))
  expect(await (await load(host)).now()).toEqual({ line: 'New.', boss: 'the new Boss' })
  expect(host.mocks.fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://raw.githubusercontent.com/scalpelpoe/scalpel-scalpy/main/scalpy.md',
    'https://raw.githubusercontent.com/scalpelpoe/scalpel-scalpy/main/bosses.txt',
  ])
  expect(host.data.get('script')).toEqual({ script: says('New.'), bosses: BOSSES, version: '1.0.1' })
})

it("doesn't store what it already has", async () => {
  const host = fakeContext({ script: { script: says('Same.'), bosses: BOSSES, version: '1.0.1' } })
  online(host, says('Same.'))
  expect(await (await load(host)).now()).toMatchObject({ line: 'Same.' })
  expect(host.mocks.set).not.toHaveBeenCalled()
})

it('stores new boss names, also when the lines are the same', async () => {
  const host = fakeContext({ script: kept('Same.') })
  online(host, says('Same.'))
  await (await load(host)).now()
  expect(host.data.get('script')).toMatchObject({ bosses: BOSSES })
})

describe("when GitHub can't help", () => {
  it('uses the built-in files the first time', async () => {
    const host = fakeContext()
    expect(await (await load(host)).now()).toEqual({ line: 'Built in.', boss: 'the built-in Boss' })
    expect(host.mocks.log).toHaveBeenCalledOnce()
  })

  it('uses the last files it got', async () => {
    const host = fakeContext({ script: kept('Kept.') })
    expect(await (await load(host)).now()).toEqual({ line: 'Kept.', boss: 'the kept Boss' })
  })

  it('uses the built-in files after an update of the plugin, because they are newer', async () => {
    const host = fakeContext({ script: kept('Kept.', '1.0.0') })
    expect(await (await load(host)).now()).toMatchObject({ line: 'Built in.' })
  })

  it.each([
    ['an error page', says('Error.'), { status: 404 }],
    ['an empty file', '', {}],
    ['a file without lines', '# Triggers\n## One\nwhen: poke\n', {}],
    ['a file with every trigger off', says('Off.').replace('- ', 'off: yes\n- '), {}],
    ['no boss names', says('New.'), { bosses: '' }],
  ])('ignores %s', async (_what, script, options) => {
    const host = fakeContext({ script: kept('Kept.') })
    online(host, script, options)
    expect(await (await load(host)).now()).toMatchObject({ line: 'Kept.' })
    expect(host.data.get('script')).toEqual(kept('Kept.'))
  })

  it.each([['text'], [{ script: 5 }], [{ ...kept(''), script: '' }]])('ignores a broken copy: %j', async (script) => {
    expect(await (await load(fakeContext({ script }))).now()).toMatchObject({ line: 'Built in.' })
  })

  it('still starts when the storage fails', async () => {
    const host = fakeContext()
    host.mocks.get.mockRejectedValue(new Error('disk'))
    host.mocks.set.mockRejectedValue(new Error('disk'))
    online(host, says('New.'))
    expect(await (await load(host)).now()).toMatchObject({ line: 'New.' })
  })
})

describe('a slow connection', () => {
  it('stops waiting after 3 seconds, but keeps the files for the next time', async () => {
    const host = fakeContext({ script: kept('Kept.') })
    online(host, says('New.'), { delay: 10_000 })
    const loading = await load(host)
    await vi.advanceTimersByTimeAsync(2900)
    expect(await loading.now()).toBeUndefined()
    await vi.advanceTimersByTimeAsync(100)
    expect(await loading.now()).toMatchObject({ line: 'Kept.' })
    await vi.advanceTimersByTimeAsync(7000)
    expect(host.data.get('script')).toMatchObject({ script: says('New.') })
  })

  it('stores nothing once he has been stopped', async () => {
    const host = fakeContext()
    online(host, says('New.'), { delay: 10_000 })
    await load(host)
    await vi.advanceTimersByTimeAsync(5000)
    stopping.abort()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(host.data.size).toBe(0)
  })
})

it('uses your own files in a local build', async () => {
  vi.stubEnv('MODE', 'own-files')
  const host = fakeContext({ script: kept('Kept.') })
  online(host, says('New.'))
  expect(await (await load(host)).now()).toMatchObject({ line: 'Built in.' })
  expect(host.mocks.fetch).not.toHaveBeenCalled()
})
