# ShowMastr

**Bring an idea and a guest. Leave with an episode.** Built for [Fly.io Hack-mas 2026](https://fly.io/hackmas/).

**Try it: https://showmastr-cawbg.sprites.app**

Plenty of people have an idea for a show and a friend to play it with. What they don't have is a writer, a host and an editor. ShowMastr is an AI agent that does all three jobs.

1. **Tell it your idea.** "Lagos food, for people who think they know jollof."
2. **It plans the episode:** a title, the games and what each round is about. Ask for changes, or approve it.
3. **Invite a guest.** One link, no accounts. Nobody free? Play against the host.
4. **It hosts.** On a video call, it asks, listens, looks, judges and keeps score, out loud.
5. **It hands over the episode:** the full video, a vertical clip of the best moment, and a title and caption to post.
6. **It comes back with the next one.** Every morning it has a new idea waiting, based on what you've made.

The videos are in your colour, under your title, and never mention ShowMastr.

## The games

| Game | What the players do | What ShowMastr does |
|---|---|---|
| **Explain it badly** | One explains something without its obvious words, the other guesses | Listens, catches banned words, scores the explanation |
| **Do it on camera** | Thirty seconds to do something silly | Looks at one photo from each camera and says who did it better |
| **Five clues** | Guess the thing. The earlier, the more it's worth | Writes clues from hard to easy |
| **Sell it** | Thirty seconds to pitch a useless product | Invents the product, listens, decides if it would buy |
| **Closest wins** | Both guess a number | Writes the question and marks it |
| **Quick quiz** | Three questions, and speed counts | Writes the questions |

An episode has one to four rounds. Pick one game, or let ShowMastr choose what suits the idea.

## Why it's an agent

- **It plans, and takes notes.** You approve the plan before anything is written. You don't see the questions, because you're playing too.
- **It makes decisions live,** about what people really said and did.
- **It remembers** what you've made, so questions aren't repeated.
- **It finishes the job:** it picks the best moment and writes the post.
- **It works while you're away:** the Sprite wakes itself each morning to think up your next episode.

## How it uses Sprites

| Piece | What it does here |
|---|---|
| **Connectors** | Google Gemini plans, writes, looks and judges. Deepgram is the host's voice and ears. The gateway adds the keys, so there are none in this code, on the disk or in the process. |
| **Disk** | Shows and past episodes are in one SQLite file that's still there after a sleep. A show picks up where it was after a restart. |
| **Service** | The web server. An open show keeps the Sprite awake. With nobody there, it sleeps. |
| **Automation** | `npm run morning`, once a day. |

There are no packages to install: only Node, its built-in SQLite, and what browsers can already do. Players' video goes straight from one browser to the other, and both videos are made in the browser, so the Sprite never handles video.

If an AI service is down or the daily limit is reached, the show runs on ready-made cards, and the creator is told it isn't about their idea.

## Run it

You need Node 22.18 or later.

```sh
npm test
npm start   # http://localhost:8080
```

Away from a Sprite there are no connectors, so you get the ready-made cards and your browser's own voice. To try two players on one computer, use two different browsers.

### On a Sprite

1. In the Fly.io dashboard, open **Sprites > Connectors** and add **Google Gemini** and **Deepgram**. Allow your Sprite to use them.
2. Copy this folder to `/home/sprite/show`, then:

```sh
fly sprites services register http -s SPRITE --port 8080 --cwd /home/sprite/show -- node src/server.ts
fly sprites automations create SPRITE morning --cron '0 6 * * *' --exec --after sleep_if_woken -- /bin/sh -c 'cd /home/sprite/show && node src/morning.ts'
fly sprites config update SPRITE --url-auth public
```

## Privacy

- For adults, and both players agree to be filmed before they join.
- The videos never leave the players' devices.
- What players say to the host goes to Deepgram as sound and to Gemini as words. Each camera challenge sends Gemini one photo from each player. The sound and photos are never written to the disk.
- No accounts. A random cookie is your seat. The morning job erases shows after a day, and past episodes after 30 days away. **Forget my episodes** does it at once.

## Good to know

- Some mobile networks won't let two browsers connect directly. The show goes on without the other player's video.
- Without a camera or microphone you can type instead.
- Keep the page open and in front while you play: it's recording.

## Credits

The games and fonts come from [Symbal](https://symbal.fun), by the same maker. The code was written for Hack-mas, with Claude Code. Fonts: Unbounded and Onest, under the SIL Open Font License (see `public/fonts`).
