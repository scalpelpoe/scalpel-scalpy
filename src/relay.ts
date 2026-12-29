import type { PoeItem } from '@scalpelpoe/plugin-sdk'

// Scalpel gives the item you look at to its main window only, and he lives in another one.
const CHANNEL = 'scalpy-item'

export function openItemRelay(): { send(item: PoeItem): void; close(): void } {
  const channel = new BroadcastChannel(CHANNEL)
  return {
    send: (item) => channel.postMessage(item),
    close: () => channel.close(),
  }
}

/** Calls the handler for each item the main window sends, until the returned function is called. */
export function onRelayedItem(handler: (item: PoeItem) => void): () => void {
  const channel = new BroadcastChannel(CHANNEL)
  channel.onmessage = ({ data }) => handler(data)
  return () => channel.close()
}
