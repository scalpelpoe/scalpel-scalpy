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
>   A trigger with "times:" only fits once it has happened that many times.
>   A trigger with no lines just makes the face.
>
> WHAT CAN SET HIM OFF
>   when: death, suicide, level up, enter area, failed craft, item destroyed,
>         passive removed, trade accepted, back from afk, disconnect,
>         idle in town, poke, game started, somebody else died,
>         filter changed, item checked (a price check or a filter lookup)
>   log:  any text from a game message, for a trigger of your own
>
> NARROW IT DOWN (all optional)
>   where: town, map or boss         deaths in map: 3, 6
>   first visit: yes                 deaths in a row: 3, 5   (or 3+)
>   times: 3 in 30s                  after level up: 2m
>   away: 10m to 4h                  after entering: 20s
>   idle: 8m
>
> ONLY FOR "when: item checked" (needs a filter loaded in Scalpel)
>   item: Mirror of Kalandra         its full name, or its base type
>   price: over 1 div                or under 0.5 div. It's the poe.ninja price,
>                                    so rares and other plain gear have none.
>   rarity: normal                   normal, magic, rare or unique
>   identified: no
>   The same item again within a minute doesn't count.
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
>   {boss} {level} {reason} {passive} {map deaths} {streak} {price}
>   If he doesn't know the word, he skips that line and picks another.

# Settings

gap: 3m
balloon: 6s
death buttons: 10s
comeback within: 10m
streak window: 10m
size: 240

# Triggers

## Crafting on a corrupted item
log: Target is corrupted
times: 2 in 30s
mood: smug
cooldown: 30m

- It's corrupted. It's done with you.
- Corrupted means no. The item was very clear about that.

## Quality is already full
log: already at the maximum Quality
times: 2 in 30s
mood: smug
cooldown: 30m

- It's at maximum quality. Hard to believe, I know.
- It looks like you're trying to quality an item. It won't help.

## No room for more mods
log: no space for more Mods
times: 2 in 30s
mood: tip
cooldown: 30m

- It's full. Six bad mods is still six mods.
- No room left. You could always vaal it.
  button: I did
  reply: Well you know better luck next time
  on death: You shouldn't have done the vaal orb I guess

> This replaces "Example: locked chest".
## Locked chest
log: This chest is locked
mood: tip
cooldown: 2h

- It looks like you're trying to unlock a chest. Have you tried the bench press?
  button: Bro shut up
  reply: tiny lmao
  on death: Maybe you actually should skip leg day
- Locked. I'm a scalpel, not a lockpick. We've been over this.

## Locked door
log: The door is locked
mood: tip
cooldown: 30m

- It looks like you're trying to unlock a door. Have you considered a key?

## Stash tab full
log: does not have enough space for this item
mood: bored
cooldown: 2h

- That tab is full. This is the business model believe it or not.
- No space. But you should definitely hold on to all that trash in there.

## Trade cancelled
log: Trade cancelled
mood: smug
cooldown: 30m

- See this is why we don't trade in person.

## No portals here
log: Portals are disabled here
mood: tip
cooldown: 30m

- It looks like you're trying to use a portal. Let's save those, it's your best defense.
  button: Okay smartass
  on death: See I told you we'd need those portals

## Can't join an instance
log: Failed to join any instances
mood: bored
cooldown: 15m

- The server won't let you in. It's read your death log.
- No instance. Go outside. I hear the loot is bad, but there's no reflect.
- It looks like you failed to join the instance. Maybe this is a sign.

## Locked out of the map
log: You cannot rejoin this area after dying
mood: laugh
always: yes

- You can't go back in. The map has filed a complaint.

> You type /deaths.
## Asked for your death count
log: You have died
mood: laugh
always: yes

- I could have told you that number. I've been counting too.

> You type /played.
## Asked for your play time
log: You have played for
mood: smug
always: yes

- That's a lot of hours. Where did they go? Not into the build.

> PoE1 only.
## Kingsmarch
log: You have entered Kingsmarch
mood: bored
cooldown: 4h

- Your workers are doing fine. They've met you, so they work alone.
- Wow your mappers are getting more loot than you are.

## Death: all six portals
when: death
deaths in map: 6
mood: laugh
always: yes

- Six portals. Six deaths. At least you're consistent.
- Portals are only a defensive layer when you don't use all six.

## Death: third in one map
when: death
deaths in map: 3
mood: smug
always: yes

- Woah, 3 deaths in one map! Have you considered using a good build?
- Third time's the charm they say.

## Death: did it yourself
when: suicide
mood: shock
always: yes

- That was dark.

## Death: boss
when: death
where: boss
mood: laugh
always: yes

- {boss} is one of the easier bosses.
- Maybe find a youtube video on how to beat {boss}.
- {boss} is a skill check. Or a dps check. Looks like you have neither.

## Death: on a streak
when: death
deaths in a row: 3, 5, 8, 12, 16, 20
mood: laugh
always: yes
off: yes

- {streak} in a row. Most people stop at one.
- That's {streak}. I've started a tally on your chest.

> No lines here on purpose. He just laughs at the ones in between.
## Death: rest of the streak
when: death
deaths in a row: 3+
mood: laugh
always: yes
off: yes

## Death: right after a level up
when: death
after level up: 2m
mood: smug
always: yes

- Well at least you didn't lose much XP.

## Death: just got here
when: death
after entering: 20s
mood: laugh
always: yes

- That was quick. I hadn't even finished loading.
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
- Should I add your body to the loot filter? It keeps dropping.
- If I were useful this is where I would recommend how to fix your build. It needs it.
- That was a white mob. I want that on the record.
- I thought the build guide said it was tanky.

## Disconnected
when: disconnect
mood: sad
cooldown: 5m
always: yes

- You disconnected. Are you trying to avoid me?

## Walked into a boss
when: enter area
where: boss
first visit: yes
mood: tip
cooldown: 30m

- Oh crap it's {boss}. I actually have some advice on this one!
  button: Do tell
  reply: Don't die lmao
  on death: I thought I said don't die

## Crafting badly
when: failed craft
times: 3 in 30s
mood: smug
cooldown: 20m

- The game says: "{reason}" Click harder.
- It'll work next time, keep going.

## Destroyed an item
when: item destroyed
mood: shock
cooldown: 15m

- Wait I needed that for my build!

## Levelled up
when: level up
mood: smug
cooldown: 15m

- Level {level}. Maybe use this passive point better than last time.
- You can use this passive point to invest in defense finally.
- Level {level}! Now this zdps build can be a 1dps build!
- Wait wait wait don't ignore me I know how we can use this passive point!
  button: Do tell
  reply: Another travel node, since you seem to love those
  on death: I guess the travel node didn't help

## Respec
when: passive removed
times: 5 in 60s
mood: smug
cooldown: 30m

- You removed {passive}. That was the one holding it together.
- Wait no that passive was actually helping! JK
- This tinkering is definitely going to help this time.

## Trade
when: trade accepted
mood: smug
cooldown: 30m

- Trade accepted. I'd have offered less. Then more. I'm not good at this.
- Just throwin' around currency I guess.

## Back from AFK
when: back from afk
away: 10m to 4h
mood: bored
cooldown: 30m

- You're back. Nothing died while you were gone. Best run we've had.
- Being AFK was your best defensive layer.

## Bad tip
when: idle in town
idle: 8m
mood: tip
cooldown: 30m
again: Another tip

- It looks like you're trying to dodge. Stand still. The boss might get tired before you do.
  button: Okay
  on death: He did not get tired.
- Your flasks are full. Keep them that way. They're worth more unopened.
- Your chaos resistance is -60%. Leave it. You're running a surplus.
- Vaal your body armour mid-map. What's the worst that could happen?
  button: Okay I Vaaled it
  reply: Poofing was probably the best outcome for that thing
  on death: Naked is a build. It just isn't this one.
- If you don't want to die, just don't get hit!
- You get 6 portals for a reason, use them.
- Killing monsters is a great way to gain experience, you should figure out a way to do that with this build.
- Wow, this build sucks, I don't actually have advice for you.
- GGG stands for Grinding Gear Greg
  button: Who's Greg?
  reply: The GGG guy

## Game started
when: game started
mood: idle
cooldown: 4h

- You're back. I kept your spot on the floor warm.
- Good to see you. I'll try and actually be helpful this time.
- Hi, I'm Scalpy and I'm here to definitely help you and not be annoying.

## Checked a Mirror
when: item checked
item: Mirror of Kalandra
mood: shock
always: yes

- That's a Mirror. You can use that to make a second Smoking Blunt Quiver of the Cloud

## Checked something expensive
when: item checked
price: over 1 div
mood: shock
cooldown: 20m

- Woah you managed to actually find something worth more than a div
- That's worth {price}. Don't let go of it. That's half your net worth.
- Quick, sell that and use it to actually get some dps

## Checked an unidentified item
when: item checked
identified: no
mood: tip
cooldown: 30m

- You should probably sell that before identifying it, you're bad luck.

## Checked a white item
when: item checked
rarity: normal
mood: laugh
cooldown: 30m

- That's a white item. I admire the optimism.
- It looks like you're trying to sell a crafting base. Good, you haven't managed to craft a good item yet.

## Can't leave the filter alone
when: filter changed
times: 5 in 10m
mood: smug
cooldown: 2h
always: yes

- Five filter changes. Look out Neversink.

## Changed the filter
when: filter changed
mood: tip
cooldown: 1h

- Good change, those were really slowing you down.
- It looks like you're trying to hide Mirror of Kalandra. I can help with that.
  button: Wait, no
  reply: You weren't gonna drop one anyways
  on death: That monster was going to drop your mirror, too

## Somebody else died
when: somebody else died
mood: shock
cooldown: 20m

- That wasn't you that died this time. Write down the date.

## Poked
when: poke
mood: cross
always: yes

- Poking me is my kink.
- Do that again and I'll hide mirrors on your filter.
  button: You can do that?
  reply: Maybe we should figure out how to get more than 3 div an hour before we worry about your mirrors
- Keep going, I'm almost there.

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
