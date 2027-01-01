# Sleigh My Day

**Your to-do list is a game show now.** Built for [Fly.io Hack-mas 2026](https://fly.io/hackmas/).

Tell Chip Tinsel, a gingerbread man in a sequin jacket, what you have to do today. He turns it into a show where you're the only contestant:

1. **Spill it.** Type or say your day, as messy as it is.
2. **Get a head start.** Every round opens with work already done: the message drafted, or the first moves laid out. Then the clock starts.
3. **Win knitwear.** Tell Chip what you did and he rules on it. Finished tasks are knitted into your sweater as a picture he designed for that task. Skipped ones become a lump of coal, and he remembers those.

At the end you take home one sweater nobody should own.

## Why it's an agent and not a joke with a text box

- It plans: a messy paragraph becomes ordered rounds with honest times.
- It does work: drafts and first steps are written before you press play.
- It remembers: dodged tasks come back in the next show.
- It acts without you: every morning the Sprite wakes itself, and Chip reads who dodged what and writes how he'll greet them.

## How it uses Sprites

| Piece | What it does here |
|---|---|
| **Connectors** | Google Gemini writes the show, the rulings and the knitting charts. Deepgram is Chip's voice and ears. The gateway adds the keys, so there are none in this code, on the disk or in the process. |
| **Disk** | Shows, sweaters and grudges are in one SQLite file that's still there after a sleep. |
| **Service** | The web server, which starts again each time the Sprite wakes. |
| **Automation** | `npm run morning`, once a day. |

No packages to install: only Node, its built-in SQLite and a canvas that draws one stitch at a time.

If an AI service is down or the daily limit is reached, an understudy runs the show with ready-made lines, so it never stops halfway.

## Run it

You need Node 22.18 or later.

```sh
npm test
npm start   # http://localhost:8080
```

Away from a Sprite there are no connectors, so you get the understudy and your browser's own voice.

### On a Sprite

1. In the Fly.io dashboard, open **Sprites > Connectors** and add **Google Gemini** and **Deepgram**. Allow your Sprite to use them.
2. Copy this folder to `/home/sprite/show`, then:

```sh
fly sprites services register http -s SPRITE --port 8080 --cwd /home/sprite/show -- node src/server.ts
fly sprites automations create SPRITE morning --cron '0 6 * * *' --exec --after sleep_if_woken -- /bin/sh -c 'cd /home/sprite/show && node src/morning.ts'
fly sprites config update SPRITE --url-auth public
```

## Privacy

No accounts. A random cookie is your seat in the studio. Your list goes to Google and Deepgram to write and voice the show. Everything is erased after 30 days away, or at once with **erase everything**. Lists are never written to the logs.

## Credits

The colours and fonts come from [Symbal](https://symbal.fun), by the same maker. Fonts: Unbounded and Onest, under the SIL Open Font License (see `public/fonts`).
