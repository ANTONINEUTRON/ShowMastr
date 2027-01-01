import { draw } from "./sweater.js";

/** The picture everybody sees, and what gets recorded: 1280 by 720, drawn again for every frame. */
const [WIDE, HIGH] = [1280, 720];
const PANEL = { wide: 480, high: 360, top: 44, left: [32, 768] };
const GOLD = "#ffc93c";
const PAPER = "#fbf7fc";
const DARK = "#1a0626";
const BULBS = ["#ff4d5e", "#35d07f", "#ffd75e", "#ff9cf0"];
const KNIT = 1800;

export class Television {
  constructor(canvas, videos) {
    this.canvas = canvas;
    this.pen = canvas.getContext("2d");
    /** One for each player's place, or null for Chip and anybody without a camera. */
    this.videos = videos;
    this.view = null;
    this.drift = 0;
    this.talking = false;
    this.chip = Object.assign(new Image(), { src: "/chip.svg" });
    this.wool = [0, 1].map(() => Object.assign(document.createElement("canvas"), { width: 704, height: 560 }));
    this.knitted = ["", ""];
    this.knitting = [0, 0];
    this.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  show(view) {
    this.view = view;
    this.drift = view.now - Date.now();
    view.players.forEach(({ patches }, i) => {
      const now = JSON.stringify(patches);
      if (now === this.knitted[i]) return;
      const newest = view.result?.roundTo && !this.calm ? view.step.round : -1;
      this.knitted[i] = now;
      this.knitting[i] = newest < 0 ? 0 : performance.now();
      if (patches.length) draw(this.wool[i], patches, newest < 0 ? {} : { newest, until: 0 });
    });
  }
  start() { if (!this.on) { this.on = true; const next = (now) => { if (!this.on) return; this.frame(now); requestAnimationFrame(next); }; requestAnimationFrame(next); } }
  stop() { this.on = false; }

  frame(now) {
    const { pen, view } = this;
    if (!view) return;
    pen.setTransform(this.canvas.width / WIDE, 0, 0, this.canvas.height / HIGH, 0, 0);
    const sky = pen.createRadialGradient(640, 200, 40, 640, 360, 800);
    sky.addColorStop(0, "#6a1fa8"); sky.addColorStop(0.55, "#2c0a45"); sky.addColorStop(1, "#0d0416");
    pen.fillStyle = sky;
    pen.fillRect(0, 0, WIDE, HIGH);
    for (let i = 0; i < 40; i++) this.dot(16 + i * 32, 16, 6, BULBS[i % 4], (i + Math.floor(now / 600)) % 2 || this.calm ? 1 : 0.3);
    view.players.forEach((player, i) => this.player(player, i, now));
    if (view.players.length < 2) this.empty();
    this.middle(now);
    this.board();
  }

  player(player, i, now) {
    const { pen, view } = this;
    const [left, { wide, high, top }] = [PANEL.left[i], PANEL];
    const crowned = view.winners?.includes(i);
    pen.save();
    this.box(left, top, wide, high, 22); pen.clip();
    pen.fillStyle = "#1f0c2f"; pen.fillRect(left, top, wide, high);
    const video = this.videos[i];
    if (video?.videoWidth) this.cover(video, left, top, wide, high);
    else if (player.chip) pen.drawImage(this.chip, left + 90, top + 20 + (this.talking && !this.calm ? Math.sin(now / 90) * 5 : 0), 300, 400);
    else { this.dot(left + wide / 2, top + 160, 84, ["#ff8c00", "#8b2be2"][i], 1); this.words(player.name.slice(0, 1).toUpperCase(), left + wide / 2, top + 192, 90, PAPER, { face: "Unbounded" }); }
    // The winner wears it: heads go through the hole.
    if (crowned && player.patches.length) pen.drawImage(this.wool[i], left + 10, top + high * 0.42, wide - 20, (wide - 20) * 0.8);
    pen.restore();
    pen.lineWidth = 6; pen.strokeStyle = crowned || view.result?.roundTo?.includes(i) ? GOLD : ["#ff8c00", "#8b2be2"][i];
    this.box(left, top, wide, high, 22); pen.stroke();

    const y = top + high + 14;
    pen.fillStyle = DARK; this.box(left, y, wide, 56, 16); pen.fill();
    this.words(player.name + (player.here ? "" : " (gone)"), left + 20, y + 38, 28, PAPER, { align: "left", most: wide - 250, weight: 700 });
    const gained = view.result?.points[i];
    this.words(gained ? `+${gained}  ${player.points}` : String(player.points), left + wide - (crowned || !player.patches.length ? 20 : 126), y + 40, 32, GOLD, { align: "right", face: "Unbounded" });
    if (!crowned && player.patches.length) {
      if (this.knitting[i]) {
        const part = Math.min(1, (now - this.knitting[i]) / KNIT);
        draw(this.wool[i], player.patches, part < 1 ? { newest: view.step?.round ?? -1, until: Math.floor(part * 144) } : {});
        if (part === 1) this.knitting[i] = 0;
      }
      const big = this.knitting[i] ? 1.9 : 1;
      pen.drawImage(this.wool[i], left + wide - 112 * big, y + 58 - 90 * big, 112 * big, 90 * big);
    }
  }
  empty() {
    const { pen } = this;
    const left = PANEL.left[1];
    pen.setLineDash([14, 12]); pen.lineWidth = 5; pen.strokeStyle = "#a37fba"; this.box(left, PANEL.top, PANEL.wide, PANEL.high, 22); pen.stroke(); pen.setLineDash([]);
    this.words("Your friend goes here", left + PANEL.wide / 2, PANEL.top + 190, 30, PAPER, { weight: 650 });
  }

  middle(now) {
    const { pen, view } = this;
    const { phase, step, until } = view;
    const bob = this.talking && !this.calm ? Math.sin(now / 90) * 6 : 0;
    const chipPlays = view.players.some(({ chip }) => chip);
    if (step) {
      this.words(`Round ${step.round + 1} of ${view.rounds}`, 640, 66, 21, PAPER, { weight: 600, most: 230 });
      this.words(step.title, 640, 98, 24, GOLD, { face: "Unbounded", most: 232, lines: 2 });
    }
    if (phase === "act" && until) {
      const left = Math.max(0, until - Date.now() - this.drift);
      const late = left < 5000;
      pen.lineWidth = 12; pen.lineCap = "round";
      pen.strokeStyle = "#ffffff30"; pen.beginPath(); pen.arc(640, 204, 48, 0, 7); pen.stroke();
      pen.strokeStyle = late ? "#ff6270" : GOLD; pen.beginPath(); pen.arc(640, 204, 48, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * left) / Math.max(1, until - view.began)); pen.stroke();
      this.words(String(Math.ceil(left / 1000)), 640, 218, 38, PAPER, { face: "Unbounded" });
      if (!chipPlays) pen.drawImage(this.chip, 555, 262, 170, 227);
    } else if (!chipPlays || !step) pen.drawImage(this.chip, 530, 160 + bob, 220, 293);
    else this.words(phase === "judging" ? "Judging" : "", 640, 220, 26, GOLD, { face: "Unbounded" });
  }

  /** What's going on, in words, so the recording makes sense on its own. */
  board() {
    const { pen, view } = this;
    const { phase, step, line } = view;
    const [left, top, wide, high] = [32, 494, 1216, 200];
    pen.fillStyle = PAPER; this.box(left, top, wide, high, 22); pen.fill();
    pen.lineWidth = 8; pen.strokeStyle = "#e0182d"; pen.setLineDash([22, 22]); this.box(left, top, wide, high, 22); pen.stroke();
    pen.strokeStyle = "#0fa958"; pen.lineDashOffset = 22; pen.stroke(); pen.setLineDash([]); pen.lineDashOffset = 0;
    const say = (words, more = {}) => this.words(words, 640, top + 30, 36, DARK, { weight: 650, most: wide - 90, lines: 4, middle: high - 60, ...more });
    if (phase === "lobby") return say("Chip is doing his hair. The show starts when you're both here.");
    if (phase === "writing") return say("Chip is writing your show...");
    if (step?.question && (phase === "act" || phase === "reveal" || phase === "judging")) {
      this.words(step.question.question, 640, top + 46, 30, DARK, { weight: 700, most: wide - 80 });
      step.question.options.forEach((option, i) => {
        const [x, y] = [left + 24 + (i % 2) * 590, top + 66 + Math.floor(i / 2) * 62];
        const right = step.question.correct === i;
        pen.fillStyle = right ? "#08703a" : "#2b1440"; this.box(x, y, 578, 54, 14); pen.fill();
        this.words(option, x + 289, y + 37, 27, PAPER, { weight: 650, most: 440 });
        step.picked.forEach((pick, who) => { if (pick === i && step.question.correct !== null) this.dot(x + (who ? 548 : 30), y + 27, 13, ["#ff8c00", "#b46bff"][who], 1); });
      });
      return;
    }
    if (phase === "act" && step?.kind === "badly") {
      const last = step.guesses.slice(-3).map(({ words }) => `"${words}"`).join("   ");
      return say(step.clue ?? (last ? `Is it... ${last}` : `${view.players[step.by].name} is explaining. Badly.`));
    }
    if (phase === "act" && step?.clues) {
      const last = step.guesses.at(-1);
      this.words(`Clue ${step.clues.length} of 5, for ${120 - 20 * step.clues.length} points`, 640, top + 44, 24, "#a01022", { weight: 700 });
      if (last) this.words(`"${last.words}"? No!`, 640, top + 180, 24, "#5b2a72", { weight: 650, most: wide - 90 });
      return this.words(step.clues.at(-1), 640, top + 54, 38, DARK, { weight: 700, most: wide - 90, lines: 2, middle: 96 });
    }
    if (phase === "act" && step?.product) return say(`${view.players[step.by].name} is selling: ${step.product}`);
    if (step?.figure && (phase === "act" || phase === "reveal")) {
      this.words(phase === "act" ? step.figure : line.words, 640, top + 14, 32, DARK, { weight: 700, most: wide - 90, lines: 2, middle: 96 });
      step.numbers.forEach((one, i) => {
        const x = left + 24 + i * 590;
        pen.fillStyle = view.result?.points[i] ? "#08703a" : "#2b1440"; this.box(x, top + 118, 578, 60, 14); pen.fill();
        this.words(`${view.players[i].name}: ${one === null ? (phase === "act" ? "thinking..." : "nothing") : phase === "act" ? "locked in" : one}`, x + 289, top + 158, 30, PAPER, { weight: 700, most: 540 });
      });
      return;
    }
    if (phase === "act" && step?.task) return say(step.task);
    if (phase === "judging") return say(step?.kind === "dare" ? "Chip is looking very closely..." : "Chip is thinking. It takes a while.");
    return say(line?.words ?? "");
  }

  dot(x, y, size, colour, strength) { const { pen } = this; pen.globalAlpha = strength; pen.fillStyle = colour; pen.beginPath(); pen.arc(x, y, size, 0, 7); pen.fill(); pen.globalAlpha = 1; }
  box(x, y, wide, high, round) { this.pen.beginPath(); this.pen.roundRect(x, y, wide, high, round); }
  /** Fills the space and cuts off what sticks out. Not mirrored, so words people hold up can be read in the recording. */
  cover(video, left, top, wide, high) {
    const { pen } = this;
    const scale = Math.max(wide / video.videoWidth, high / video.videoHeight);
    const [w, h] = [video.videoWidth * scale, video.videoHeight * scale];
    pen.drawImage(video, left + (wide - w) / 2, top + (high - h) / 2, w, h);
  }
  words(text, x, y, size, colour, { align = "center", face = "Onest", weight = 800, most = 1200, lines = 1, middle = 0 } = {}) {
    const { pen } = this;
    pen.textAlign = align; pen.fillStyle = colour;
    let rows = [];
    // Smaller and smaller until it fits.
    for (let now = size; now > 12; now -= 2) {
      pen.font = `${weight} ${now}px ${face}, sans-serif`;
      rows = [""];
      for (const word of text.split(" ")) { const longer = rows.at(-1) ? `${rows.at(-1)} ${word}` : word; if (rows.at(-1) && lines > 1 && pen.measureText(longer).width > most) rows.push(word); else rows[rows.length - 1] = longer; }
      size = now;
      if (rows.length <= lines && rows.every((row) => pen.measureText(row).width <= most)) break;
    }
    const start = middle ? y + (middle - rows.length * size * 1.25) / 2 + size : y;
    rows.forEach((row, i) => pen.fillText(row, x, start + i * size * 1.25));
  }
}
