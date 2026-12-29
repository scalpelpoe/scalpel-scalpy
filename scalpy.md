> Everything Scalpy says, and when he says it. Save it, and the preview updates.
> Push it to main on GitHub, and everybody gets it the next time they start Scalpel.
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
>         randomly, time in map, time in hideout, filter changed,
>         item checked (a price check or a filter lookup),
>         and from Scalpel 1.1.1-rc3 on: tier changed, no item found,
>         trade rate limit, live search hit, scalpel updated
>   log:  any text from a game message, for a trigger of your own
>
> NARROW IT DOWN (all optional)
>   where: town, hideout, map, boss  deaths in map: 3, 6
>   first visit: yes                 deaths in a row: 3, 5   (or 3+)
>   times: 3 in 30s                  after level up: 2m
>   away: 10m to 4h                  after entering: 20s
>   idle: 8m                         chance: 25%             (or 1 in 4)
>
>   With a "chance:", he picks the next trigger that fits when it isn't its turn.
>
> ONLY FOR "when: item checked" (needs a filter loaded in Scalpel)
>   item: Mirror of Kalandra         its full name, or its base type
>   price: over 1 div                or under 0.5 div. It's the poe.ninja price,
>                                    so rares and other plain gear have none.
>   rarity: normal                   normal, magic, rare or unique
>   identified: no
>   The same item again within a minute doesn't count.
>
> ONLY FOR "when: randomly" (needs it)
>   every: 20m to 60m                he picks a time in between, and a new one after
>                                    each line. Only time in the game counts, and
>                                    with a "where:" only time in that place.
>
> ONLY FOR "when: time in map" AND "when: time in hideout" (both need it)
>   after: 69s                       how long you've been in there. It starts again
>                                    when you come in again, or die. For a map, zones
>                                    and boss arenas count too.
>
> ONLY FOR "when: tier changed"
>   moved: down                      or up. Down is a lower tier, or hidden.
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
- It looks like you're trying to keep everything. Would you like help letting go?

## Trade cancelled
log: Trade cancelled
mood: smug
cooldown: 30m

- See this is why we don't trade in person.
- It looks like you're trying to make a trade. It looks like they're trying not to.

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

## Death: wrong program
when: death
chance: 1 in 20
mood: shock
always: yes
comebacks: yes

- Press Ctrl+Z to undo. Wait, no. That's the other program. You're just dead.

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
- Exile has stopped responding. Would you like to send an error report?
  button: Send
  reply: Sent. They laughed.
  button: Don't send
  reply: I already sent it.

## Disconnected
when: disconnect
mood: sad
cooldown: 5m
always: yes

- You disconnected. Are you trying to avoid me?
- It looks like you're trying to leave. The server beat you to it.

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
- It looks like you're trying to fight {boss}. Would you like help writing a will?

## Crafting badly
when: failed craft
times: 3 in 30s
mood: smug
cooldown: 20m

- The game says: "{reason}" Click harder.
- It'll work next time, keep going.
- Would you like to undo that? So would everyone.

## Destroyed an item
when: item destroyed
mood: shock
cooldown: 15m

- Wait I needed that for my build!
- It looks like you're trying to throw away your worst item. You missed. It's still equipped.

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
- Congratulations, you've reached page {level}. Level. I meant level.
- Would you like to use the Passive Tree Wizard? It picks at random. It'd still be an upgrade.

## Respec
when: passive removed
times: 5 in 60s
mood: smug
cooldown: 30m

- You removed {passive}. That was the one holding it together.
- Wait no that passive was actually helping! JK
- This tinkering is definitely going to help this time.
- It looks like you're trying to fix your build. Have you tried a different one?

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
- Welcome back. I recovered an unsaved version of your document.
  button: My document?
  reply: Your character. It was also full of errors.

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
- It looks like you're writing a letter. Would you like help?
  button: What?
  reply: Exile. I meant exile. You're writing an exile.
- Would you like help with this map?
  button: Just die without help
  reply: That's the spirit.
  on death: See? You didn't need me at all.
  button: Don't show this again
  reply: Okay. I'll show it more often.

## 69 seconds
when: time in map
after: 69s
chance: 10%
first visit: yes
mood: smug
always: yes

- You have been in this map for 69 seconds without dying, nice.

## Long map: 5 minutes
when: time in map
after: 5m
chance: 50%
mood: bored
always: yes

- Five minutes. Are you clearing the map or renting it?
- Five minutes in one map. The build guide said two.
- Still in here? The monsters are starting to learn your name.
- It looks like you're trying to full clear. Your damage has other plans.
- Five minutes and you're still alive. One of those is impressive.

## Long map: 10 minutes
when: time in map
after: 10m
mood: smug
always: yes

- Ten minutes. Other people have finished the league by now.
- Ten minutes in here. Is the boss okay? Are you okay?
- I've seen glaciers with better clear speed.
- Are you stuck? Have you tried dying? It's the fastest way out.

## Long map: 20 minutes
when: time in map
after: 20m
mood: shock
always: yes

- Twenty minutes. I'm changing your address.
- Twenty minutes in one map. At this point it's a hideout.
- Did you fall asleep? Blink twice if you fell asleep.

## Hideout: 10 minutes
when: time in hideout
after: 10m
chance: 50%
mood: bored
always: yes

- Ten minutes. Did you forget how the map device works?
  button: Yes
  reply: Put the map in. Then die. You'll remember.
  button: I'm crafting
  reply: Oh no.
- You haven't died in ten minutes. This might be your best build yet.
- It looks like you're sorting your stash. Would you like help throwing it all away?
  button: No
  reply: That's what's wrong with your stash.
- Ten minutes in here. The maps are starting to feel safe.

## Hideout: 20 minutes
when: time in hideout
after: 20m
mood: smug
always: yes

- Are you waiting for a trade? They're not coming.
  button: They said 2 minutes
  reply: They always say 2 minutes.
- Twenty minutes. Your map device thinks you moved out.
- The monsters sent a card. They miss you.
  button: Aww
  on death: They really did miss you.

## Hideout: 30 minutes
when: time in hideout
after: 30m
mood: bored
always: yes

- Thirty minutes. This is just The Sims now.
- Half an hour and no loot. So, a normal map for you.
- You know you can close the game, right?
  button: Never
  reply: That's the spirit. That's also the problem.

## Random: town
when: randomly
every: 10m to 30m
where: town
mood: tip

- Everyone here has a quest for you. None of them pay well.
- You've been in town a while. The monsters are starting to relax.
- It looks like you're shopping. Have you tried having currency?
- Would you like to save your changes before closing?
  button: Closing what?
  reply: Sorry. Old job.
- You haven't clicked on me in a while. Is everything okay?
  button: I'm fine
  reply: That's what the last guy said.

## Random: hideout
when: randomly
every: 15m to 45m
where: hideout
mood: smug

- I like what you've done with the place. It's brave.
- It looks like you're avoiding a map. Would you like help with that?
- Lovely hideout. You must spend a lot of time not playing.
- Your columns are uneven. Select them all and press AutoFit.
  button: My what?
  reply: Your stash tabs. Obviously. I've always worked here.
- Tip of the day: never turn off the tip of the day.
  button: Turn it off
  reply: I can't hear you. I'm a scalpel.

## Random: map
when: randomly
every: 15m to 45m
where: map
mood: idle

- It looks like you're clearing a map. Have you tried dodging?
- I've been counting your mistakes. I ran out of fingers. I don't have fingers.
- You missed a chest back there. It was probably nothing.
- Try a pivot table. Crap, wrong program. Try a pivot. Away from the boss.

## Game started
when: game started
mood: idle
cooldown: 4h

- You're back. I kept your spot on the floor warm.
- Good to see you. I'll try and actually be helpful this time.
- Hi, I'm Scalpy and I'm here to definitely help you and not be annoying.
- Welcome to Microsoft W... Wraeclast. Welcome to Wraeclast.
- Hi! I'm your assistant. You didn't ask for one. Nobody ever does.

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
- It looks like you're trying to hide all the bad loot. Then what would you pick up?

## Changed the filter
when: filter changed
mood: tip
cooldown: 1h

- Good change, those were really slowing you down.
- It looks like you're trying to hide Mirror of Kalandra. I can help with that.
  button: Wait, no
  reply: You weren't gonna drop one anyways
  on death: That monster was going to drop your mirror, too
- I checked your filter for mistakes. I found one. It's you.

## Moved an item to another tier
when: tier changed
moved: down
mood: smug
cooldown: 30m

- You moved it down a tier. It'll remember that when it drops.

## Pressed the hotkey on nothing
when: no item found
times: 3 in 30s
mood: bored
cooldown: 30m

- There's no item under your cursor. Best price check of the day, though.
- I don't like it when you dry fire.
- Well at least you got the hotkey right

## Trade site told you to wait
when: trade rate limit
mood: laugh
cooldown: 30m

- The trade site needs a break from you. I understand.
- It looks like you're trying to price check an item. I can help with that.
  button: Do tell
  reply: 25% less than you want it to be

## Live search found something
when: live search hit
mood: tip
cooldown: 20m

- It found one! Think about it for a minute first. There's no rush.
- Woah live search integration, you're a real sniper

## Scalpel updated
when: scalpel updated
mood: smug
always: yes

- Scalpel got an update. I didn't. I don't need one.
- Woah you updated Scalpel, maybe it will suck less than this build now.

## Somebody else died
when: somebody else died
mood: shock
cooldown: 20m

- That wasn't you that died this time. Write down the date.

## Poked: won't stop
when: poke
times: 5 in 15s
mood: shock
always: yes

- If you attacked as often as you poked me your build might actually do damage.
- Are you farming me? The drop rate is zero.
- I'm not a map device. Clicking me won't open anything.
- Somewhere, a map is getting cold.
- Do you want to talk about it?
  button: No
  reply: Great. Me neither.

## Poked: in a good mood
when: poke
chance: 1 in 4
mood: laugh
always: yes

- Hehe. Stop. That tickles.
- Boop. Now we're even.
- Poking me is my kink.

## Poked
when: poke
mood: cross
always: yes

- Do that again and I'll hide mirrors on your filter.
  button: You can do that?
  reply: Maybe we should figure out how to get more than 3 div an hour before we worry about your mirrors
- Keep going, I'm almost there.
- Are you sure you want to delete your assistant?
  button: Yes
  reply: Access denied.
- Ow, that's my face.
- You click on me more than you click on loot.
- Careful. I do more damage than your build.
- I'm a surgical instrument. Show some respect.
- Can I help you? That was a joke. I can't.
  button: Please try
  reply: Okay. Have you tried not dying?
- How come we never play nightcrawlers anymore?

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
