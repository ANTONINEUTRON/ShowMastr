# Symbal ShowMastr

**Your own game show, with your own terrible host.** Built for [Fly.io Hack-mas 2026](https://fly.io/hackmas/).

**Play it: https://showmastr-cawbg.sprites.app**

Chip Tinsel is a gingerbread man in a sequin jacket. He's also a personal agent who lives on a Fly.io Sprite. Pick a game, send a friend the link, and he does the rest: writes the show, gives the tasks out loud, listens, looks, judges, keeps score and knits.

1. **Pick** a game, the number of rounds and, if you like, a theme.
2. **Invite** a friend. No accounts. Nobody free? Play against Chip.
3. **Play** on camera.
4. **Keep the recording**, ready the moment the show ends.

Win a round and Chip knits a picture for it into your sweater. Lose and it's a lump of coal. At the end the winner wears theirs, on camera, whether they like it or not.

## The games

| Game | What happens | What Chip does |
|---|---|---|
| **Explain it badly** | Say it terribly without the banned words, while your friend guesses | Writes the secret, listens to you, catches banned words, rules on it |
| **Do it on camera** | Thirty seconds to do something silly | Looks at one photo from each camera and says who did it better |
| **Five clues** | Five clues, each easier than the last. Guess early to score more | Thinks of something and writes the clues |
| **Sell it** | Thirty seconds to pitch a useless product | Invents the product, listens, decides if he'd buy it |
| **Closest wins** | Both guess a number, and the nearest scores | Writes the question and insults the guesses |
| **Quick quiz** | Three questions a round, and speed counts | Writes the questions to your theme and mocks the answers |

## Why Chip is an agent

- **He plans:** he writes a new show each time, to your theme, and is told what you've already played so he doesn't repeat it.
- **He sees and hears:** he judges what you really said and really did.
- **He remembers:** he knows who beat you last time and brings it up.
- **He acts without you:** every morning the Sprite wakes itself, and Chip writes how he'll talk you into a rematch.

## How it uses Sprites

| Piece | What it does here |
|---|---|
| **Connectors** | Google Gemini writes, looks and judges, and draws the knitting charts. Deepgram is Chip's voice and ears. The gateway adds the keys, so there are none in this code, on the disk or in the process. |
| **Disk** | Shows and grudges are in one SQLite file that's still there after a sleep. A show picks up where it was after a restart. |
| **Service** | The web server. An open show keeps the Sprite awake, and an empty studio lets it sleep. |
| **Automation** | `npm run morning`, once a day. |

There are no packages to install: only Node, its built-in SQLite, and what browsers can already do. Players' video goes straight from one browser to the other, and the recording is made in the browser, so the Sprite never handles video.

If an AI service is down or the daily limit is reached, an understudy runs the show from ready-made cards. It never stops halfway.

## Run it

You need Node 22.18 or later.

```sh
npm test
npm start   # http://localhost:8080
```

Away from a Sprite there are no connectors, so you get the understudy and your browser's own voice. To try two players on one computer, use two different browsers.

### On a Sprite

1. In the Fly.io dashboard, open **Sprites > Connectors** and add **Google Gemini** and **Deepgram**. Allow your Sprite to use them.
2. Copy this folder to `/home/sprite/show`, then:

```sh
fly sprites services register http -s SPRITE --port 8080 --cwd /home/sprite/show -- node src/server.ts
fly sprites automations create SPRITE morning --cron '0 6 * * *' --exec --after sleep_if_woken -- /bin/sh -c 'cd /home/sprite/show && node src/morning.ts'
fly sprites config update SPRITE --url-auth public
```

## Privacy

- For adults, and everybody agrees to be filmed before they walk in.
- The recording never leaves the players' devices.
- Explanations go to Deepgram as sound and to Gemini as words. Each camera challenge sends Gemini one photo from each player. The sound and the photos are never written to the disk.
- No accounts. A random cookie is your seat. The morning job erases shows after a day, and what Chip remembers after 30 days away. **Make him forget me** does it at once.

## Good to know

- Some mobile networks won't let two browsers connect directly. The show goes on without the other player's video.
- Without a camera or microphone you can type instead.

## Credits

The colours and fonts come from [Symbal](https://symbal.fun), by the same maker. Fonts: Unbounded and Onest, under the SIL Open Font License (see `public/fonts`).
