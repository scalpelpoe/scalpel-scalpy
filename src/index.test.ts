import type { PoeItem } from '@scalpelpoe/plugin-sdk'
import { BLUR, FOCUS, HIDEOUT, LAUNCH, MAP, fakeContext, logLine } from './fake-context.ts'
import { onRelayedItem } from './relay.ts'

const stopOverlay = vi.hoisted(() => vi.fn())
const runOverlay = vi.hoisted(() => vi.fn(() => stopOverlay))
vi.mock('./overlay.ts', () => ({ runOverlay }))

/** A fresh copy of the plugin, as each of Scalpel's windows has one. */
async function load() {
  vi.resetModules()
  return (await import('./index.ts')).default
}
async function setup(stored: Record<string, unknown> = {}) {
  const activate = await load()
  const host = fakeContext(stored)
  const teardown = activate(host.ctx) as () => void
  return { ...host, activate, teardown }
}
const settle = () => new Promise((resolve) => setTimeout(resolve))

afterEach(() => { vi.clearAllMocks() })

it('registers him as an annotation with a hotkey', async () => {
  const { mocks } = await setup()
  expect(mocks.registerOverlay).toHaveBeenCalledExactlyOnceWith(
    { title: 'Scalpy', mode: 'annotation', hotkeyLabel: 'Toggle Scalpy' }, expect.any(Function),
  )
})

it('waits for the game, then opens once', async () => {
  const { send, mocks } = await setup()
  send(logLine(': Trade accepted.'))
  await settle()
  expect(mocks.openOverlay).not.toHaveBeenCalled()
  send(FOCUS)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledOnce()
  send(FOCUS, HIDEOUT)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledOnce()
})

it('opens on an area line when Scalpel missed the focus line', async () => {
  const { send, mocks } = await setup()
  send(MAP)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledOnce()
})

it('waits when an area loads in the background', async () => {
  const { send, mocks } = await setup()
  send(BLUR, HIDEOUT)
  await settle()
  expect(mocks.openOverlay).not.toHaveBeenCalled()
  send(FOCUS)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledOnce()
})

it('stays hidden, as it was stored when the game came up', async () => {
  const { send, data, mocks } = await setup()
  data.set('hidden', true)
  send(FOCUS)
  await settle()
  data.set('hidden', false)
  send(FOCUS, HIDEOUT)
  await settle()
  expect(mocks.openOverlay).not.toHaveBeenCalled()
})

it('does not open over another program, and tries again', async () => {
  const { send, mocks } = await setup()
  send(FOCUS, BLUR)
  await settle()
  send(HIDEOUT)
  await settle()
  expect(mocks.openOverlay).not.toHaveBeenCalled()
  send(FOCUS)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledOnce()
})

it('opens when the game is back in front before the storage is read', async () => {
  const { send, mocks } = await setup()
  send(FOCUS, BLUR, FOCUS)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledOnce()
})

it('opens again when only the game is restarted', async () => {
  const { send, mocks } = await setup()
  send(FOCUS)
  await settle()
  send(BLUR, LAUNCH)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledOnce()
  send(HIDEOUT)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledTimes(2)
  send(FOCUS, MAP)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledTimes(2)
})

it('forgets at a launch that the last game was in the background', async () => {
  const { send, mocks } = await setup()
  send(BLUR, LAUNCH, HIDEOUT)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledOnce()
})

it('reads the storage again at each launch', async () => {
  const { send, data, mocks } = await setup()
  send(FOCUS)
  await settle()
  data.set('hidden', true)
  send(LAUNCH, FOCUS)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledOnce()
  data.set('hidden', false)
  send(LAUNCH, FOCUS)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledTimes(2)
})

it.each([
  logLine('#Someone: ***** LOG FILE OPENING *****'),
  logLine(`#Someone: ${LAUNCH}`),
  logLine('***** LOG FILE OPENING *****'),
  `${LAUNCH} hi`,
])("doesn't take this for a launch: %s", async (line) => {
  const { send, mocks } = await setup()
  send(FOCUS)
  await settle()
  send(line, FOCUS, HIDEOUT)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledOnce()
})

it('opens when the storage cannot be read', async () => {
  const { send, mocks } = await setup()
  mocks.get.mockRejectedValue(new Error('no'))
  send(FOCUS)
  await settle()
  expect(mocks.openOverlay).toHaveBeenCalledOnce()
})

it('never opens from the copy that renders him, however often that copy is activated', async () => {
  const { activate, renders, send, mocks, ctx } = await setup()
  activate(ctx)
  renders[0](document.createElement('div'))
  activate(ctx)
  send(FOCUS, LAUNCH, FOCUS, HIDEOUT)
  await settle()
  expect(mocks.openOverlay).not.toHaveBeenCalled()
})

it('does not open when render starts while it reads the storage', async () => {
  const { renders, send, mocks } = await setup()
  send(FOCUS)
  renders[0](document.createElement('div'))
  await settle()
  expect(mocks.openOverlay).not.toHaveBeenCalled()
})

it('hands the container on and returns the cleanup', async () => {
  const { renders, ctx } = await setup()
  const container = document.createElement('div')
  expect(renders[0](container)).toBe(stopOverlay)
  expect(runOverlay).toHaveBeenCalledExactlyOnceWith(ctx, container)
})

it('leaves its log subscription to Scalpel', async () => {
  const { send, renders, mocks, teardown } = await setup()
  send(FOCUS)
  await settle()
  teardown()
  renders[0](document.createElement('div'))
  send(FOCUS)
  await settle()
  expect(mocks.unsubscribeLog).not.toHaveBeenCalled()
})

describe('the item you look at', () => {
  const item = { name: 'Mirror of Kalandra' } as PoeItem
  async function listen() {
    const got: unknown[] = []
    stopListening = onRelayedItem((relayed) => got.push(relayed))
    const host = await setup()
    return { ...host, got }
  }
  let stopListening = () => {}
  afterEach(() => stopListening())

  it('goes from the main window to his', async () => {
    const { look, got } = await listen()
    look(item)
    await vi.waitFor(() => expect(got).toEqual([item]))
  })

  it('is not sent by the copy that renders him, or after the plugin is unloaded', async () => {
    const first = await listen()
    first.renders[0](document.createElement('div'))
    first.look(item)
    const second = await setup()
    second.teardown()
    second.look(item)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(first.got).toEqual([])
  })
})

it('does nothing once the plugin is unloaded, also while it reads the storage', async () => {
  const first = await setup()
  first.teardown()
  first.send(FOCUS, LAUNCH, FOCUS)
  await settle()
  expect(first.mocks.openOverlay).not.toHaveBeenCalled()

  const second = await setup()
  second.send(FOCUS)
  second.teardown()
  await settle()
  expect(second.mocks.openOverlay).not.toHaveBeenCalled()
})
