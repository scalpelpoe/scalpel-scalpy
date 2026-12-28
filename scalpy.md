> Everything Scalpy says, and when he says it. Save it, and the preview updates.
> A line that starts with > is a note to yourself. He never sees it.
>
> HOW TO WRITE
>   - A line of text                 one thing he can say. Add as many as you like.
>     button: Label                  a button under that line (two at most)
>     reply: Text                    what he says when it's clicked
>     on death: Text                 saved up, and said the next time you die
>
> HOW TRIGGERS WORK
>   For each event he reads from the top and uses the FIRST trigger that fits.
>   So put the special ones above the general ones.
>   A trigger with no lines just makes the face.
>
> WHAT CAN SET HIM OFF
>   when: death, suicide, level up, enter area, failed craft, item destroyed,
>         passive removed, trade accepted, back from afk, disconnect,
>         idle in town, poke
>   log:  any text from a game message, for a trigger of your own
>
> NARROW IT DOWN (all optional)
>   where: town, map or boss         deaths in map: 3, 6
>   first visit: yes                 deaths in a row: 3, 5   (or 3+)
>   times: 3 in 30s                  after level up: 2m
>   away: 10m to 4h                  after entering: 20s
>   idle: 8m
>
> HOW IT FEELS
>   mood: idle, tip, smug, laugh, shock, sad, cross, bored
>   cooldown: 20m                    how long before this trigger can fire again
>   always: yes                      ignores the gap between lines
>   comebacks: yes                   uses a saved "on death" line if there is one
>   again: Label                     adds a button that picks another line
>   off: yes                         turns the trigger off
>
> WORDS HE FILLS IN
>   {boss} {level} {reason} {passive} {map deaths} {streak}
>   If he doesn't know the word, he skips that line and picks another.

# Settings

gap: 3m
balloon: 6s
death buttons: 10s
comeback within: 10m
streak window: 10m
size: 240

# Triggers

## Death: all six portals
when: death
deaths in map: 6
mood: laugh
always: yes

- Six portals. Six deaths. At least you're consistent.
- That was the last portal. The map wins. It wasn't close.

## Death: third in one map
when: death
deaths in map: 3
mood: smug
always: yes

- Three deaths in one map. The monsters have started a group chat.
- Third time in here. Should I have your mail sent to this map?

## Death: did it yourself
when: suicide
mood: shock
always: yes

- You killed yourself. I had nothing to do with it. For once.

## Death: boss
when: death
where: boss
mood: laugh
always: yes

- {boss} didn't even stand up.
- {boss} says thanks for coming.
- Good news. You found the boss.

## Death: on a streak
when: death
deaths in a row: 3, 5, 8, 12, 16, 20
mood: laugh
always: yes

- {streak} in a row. Most people stop at one.
- That's {streak}. I've started a tally on your chest.

> No lines here on purpose. He just laughs at the ones in between.
## Death: rest of the streak
when: death
deaths in a row: 3+
mood: laugh
always: yes

## Death: right after a level up
when: death
after level up: 2m
mood: smug
always: yes

- You levelled up. It didn't take.
- New level, same floor.

## Death: just got here
when: death
after entering: 20s
mood: laugh
always: yes

- That was quick. I hadn't finished loading.
- You were in there for less time than the loading screen.

## Death: any other
when: death
mood: laugh
always: yes
comebacks: yes

- It looks like you're trying to die. You don't need my help with that.
  button: It was lag
  reply: Lag. Yes. The server needed two full seconds to believe it.
- Time of death: again.
- Should I add your body to the filter? It keeps dropping.
- I've been in open-heart surgery that went better. I was the scalpel.
- That was a white mob. I want that on the record.
- I checked for a pulse, then for a build. No luck with either.
- Your guide said "tanky". Your guide was written by a monster.

## Disconnected
when: disconnect
mood: sad
cooldown: 5m
always: yes

- You disconnected. The server says it's not you. It's lying.

## Walked into a boss
when: enter area
where: boss
first visit: yes
mood: tip
cooldown: 30m

- Oh good, {boss}. Stand close. Bosses respect confidence.
- A boss. Save your flasks for a real emergency.

## Crafting badly
when: failed craft
times: 3 in 30s
mood: smug
cooldown: 20m

- The game says: "{reason}" Click harder.
- It said no three times. That's practically a yes.

## Destroyed an item
when: item destroyed
mood: shock
cooldown: 15m

- Gone. It was probably worth something. They usually are.

## Levelled up
when: level up
mood: smug
cooldown: 15m

- Level {level}. The monsters levelled up too. They're just quieter about it.

## Respec
when: passive removed
times: 5 in 60s
mood: smug
cooldown: 30m

- You removed {passive}. That was the one holding it together.

## Trade
when: trade accepted
mood: smug
cooldown: 30m

- Trade accepted. I'd have offered less. Then more. I'm not good at this.

## Back from AFK
when: back from afk
away: 10m to 4h
mood: bored
cooldown: 30m

- You're back. Nothing died while you were gone. Best run we've had.

## Bad tip
when: idle in town
idle: 8m
mood: tip
cooldown: 30m
again: Another tip

- It looks like you're trying to dodge. Stand still. The boss gets tired before you do.
  button: Stand still
  on death: He did not get tired.
- The red circle on the floor is where the game wants you to stand.
  button: Stand in the circle
  on death: To be fair, you stood in it perfectly.
- Your flasks are full. Keep them that way. They're worth more unopened.
  button: Save the flasks
  on death: Five full flasks on the body. You'd make a lovely museum.
- Your chaos resistance is -60%. Leave it. You're running a surplus.
  button: Leave it
  on death: Killed by a puddle. A green one. It wasn't even trying.
- That chest has eleven rares around it. So they've already checked it for traps.
  button: Open the chest
  on death: The trap was the rares.
- Vaal your body armour mid-map. What's the worst that could happen?
  button: Vaal it
  on death: Naked is a build. It just isn't this one.

## Poked
when: poke
mood: cross
always: yes

- Careful. I'm sharp. One of us has to be.
- Do that again and I'll hide your currency.

> An example of a trigger of your own. Delete "off: yes" to turn it on.
## Example: locked chest
log: This chest is locked
off: yes
mood: tip
cooldown: 30m

- It's locked. Have you tried dying near it?

# Fixed text

go away: Go away
ask name: Somebody called {name} just died. Was that you?
ask yes: That was me
ask no: Someone else
settings: How much should I talk?
talk deaths: Only when I die
talk normal: Normal
talk chatty: Never stop
forget names: Forget my characters
