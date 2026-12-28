import type { PluginTeardown, ScalpelPluginContext } from '@scalpelpoe/plugin-sdk'

// Throwaway click test: the box swaps between clickable and click-through.
const SWITCH_SECONDS = 10

export default function activate(ctx: ScalpelPluginContext): PluginTeardown {
  let cleanup: (() => void) | null = null
  const teardown = (): void => {
    cleanup?.()
    cleanup = null
  }

  ctx.registerOverlay({ title: 'Scalpy', mode: 'annotation', hotkeyLabel: 'Toggle Scalpy' }, (container) => {
    const wrapper = document.createElement('div')
    wrapper.style.cssText = 'position:fixed;inset:0;pointer-events:none'
    const box = document.createElement('div')
    box.style.cssText =
      'position:absolute;right:24px;bottom:180px;width:240px;height:217px;box-sizing:border-box;' +
      'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:14px;' +
      'background:#f4f1e8;color:#161616;border:2px solid #161616;border-radius:10px;' +
      'font:15px/1.35 system-ui,sans-serif;text-align:center;pointer-events:auto'
    const state = document.createElement('strong')
    const countdown = document.createElement('div')
    const count = document.createElement('div')
    const button = document.createElement('button')
    button.textContent = 'Click me'
    button.style.cssText = 'font:inherit;padding:8px 20px;cursor:pointer'
    box.append(state, countdown, button, count)
    wrapper.append(box)
    container.append(wrapper)

    let clickable = true
    let visible = true
    let secondsLeft = SWITCH_SECONDS
    let clicks = 0

    const update = (): void => {
      state.textContent = clickable ? 'Clickable: clicks land on this box' : 'Click-through: clicks reach the game'
      countdown.textContent = `Switches in ${secondsLeft} s`
      count.textContent = `Clicks: ${clicks}`
      const { x, y, width, height } = box.getBoundingClientRect()
      ctx.setInteractiveRegion(visible && clickable ? { x, y, width, height } : null)
    }

    button.addEventListener('click', () => {
      clicks++
      update()
    })
    window.addEventListener('resize', update)
    const unsubscribe = ctx.onOverlayVisibility((shown) => {
      visible = shown
      update()
    })
    const timer = setInterval(() => {
      secondsLeft--
      if (secondsLeft === 0) {
        clickable = !clickable
        secondsLeft = SWITCH_SECONDS
      }
      update()
    }, 1000)
    update()

    cleanup = () => {
      clearInterval(timer)
      window.removeEventListener('resize', update)
      unsubscribe()
      ctx.setInteractiveRegion(null)
      wrapper.remove()
    }
    return teardown
  })

  return teardown
}
