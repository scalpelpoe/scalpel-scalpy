# Scalpy

A talking scalpel for [Scalpel](https://github.com/scalpelpoe/scalpel). He stands in the corner of Path of Exile 1 or 2, gives bad tips and mocks you when you die.

## Install

1. In Scalpel 1.0.7-rc4 or newer, open **Settings > Plugins**.
2. Find Scalpy and click **Install**.

He shows up when you go to the game.

**The game has to be in English.** He looks for English messages in the game log.

## Using him

- **In towns and hideouts** you can click him, drag him somewhere else, and use the buttons in his balloon. Right-click him to pick how much he talks, or to make him forget your characters.
- **In maps** clicks go straight through him. The one exception is the balloon after a death: you can click it for 10 seconds, or until you change areas.
- **The first time a character dies** he asks if it was you, because the log doesn't say. If you say yes, he remembers the name.
- **Go away** hides him until you start the game or Scalpel again.
- **A hotkey** shows or hides him. If you hide him that way, he stays away until you press it again. Set it in **Settings > Macros**, under **Plugin Hotkeys**: pick "Scalpy - Toggle Scalpy". The hotkey also brings him back after Go away.

## Privacy

He reads the game log on your computer. Scalpel also tells him which item you check, what poe.ninja says it's worth, and when your filter changes. He stores the names of your own characters, which lines he has used, and his settings. He doesn't store anything else, and he sends nothing anywhere.

When a name he doesn't know dies, he asks once if it was you. If you say it was someone else, he forgets the name when you restart Scalpel, and he never stores it.

## Writing for Scalpy

Everything he says, and when he says it, is in `scalpy.md`. The top of that file explains how it works. The boss names are in `bosses.txt`.

| Command | What it does |
|---|---|
| `npm run preview` | Opens a page in your browser where you can click every line and see him say it. It updates when you save. |
| `npm run check` | Looks for mistakes in `scalpy.md` and `bosses.txt` and tells you which line they're on. |
| `npm run replay` | Runs your own game logs through him and counts how often each trigger goes off. It only reads the logs, which don't show pokes, item checks or filter changes. |

To see your changes in the game, build him yourself. You need Node 22.18 or newer.

1. In this folder, run `npm install`, then `npm run build`. That makes the `dist` folder.
2. In Scalpel, open **Settings > Developer** and turn on **Developer mode**. If you don't see the Developer tab in the overlay, use the Scalpel app window.
3. Click **Load unpacked plugin** and pick the `dist` folder.
4. Restart Scalpel.

After a change, run `npm run build`, click **Reload** next to his name in the same tab, which copies the new files, and restart Scalpel. He's blank until the restart.

## Credits

The boss list in `bosses.txt` comes from [Exile-UI](https://github.com/Lailloken/Exile-UI) by Lailloken, used under this licence:

```
MIT License

Copyright (c) 2022 Lailloken

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
