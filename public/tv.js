/** The picture everybody sees and what gets recorded, drawn again for every frame. `tall` is the same show for a vertical clip. */
const SHAPES = {
  wide: { wide: 1280, high: 720, title: 47, panels: [[32, 72, 596, 372], [652, 72, 596, 372]], mark: [640, 258, 50], board: [32, 464, 1216, 228], size: 1 },
  tall: { wide: 720, high: 1280, title: 66, panels: [[32, 128, 656, 396], [32, 544, 656, 396]], mark: [614, 534, 50], board: [32, 960, 656, 288], size: 0.92 },
};
const PAPER = "#fbf7fc";
const INK = "#120b18";
const GREEN = "#08703a";

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const light = (parts) => parts.map((one) => one / 255).map((one) => (one <= 0.04045 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4)).reduce((sum, one, i) => sum + one * [0.2126, 0.7152, 0.0722][i], 0);
/** The creator can pick any colour, so words on it and words in it are kept readable. */
export function shades(hex) {
  let bright = rgb(hex);
  while (light(bright) < 0.22) bright = bright.map((one) => Math.ceil(one + (255 - one) * 0.12));
  return { main: hex, on: light(rgb(hex)) > 0.22 ? INK : PAPER, bright: `rgb(${bright})` };
}

export class Television {
  constructor(canvas, shape = "wide") {
    this.canvas = canvas;
    this.pen = canvas.getContext("2d");
    this.shape = SHAPES[shape];
    /** One for each player's place, or null for the host and anybody without a camera. */
    this.videos = [null, null];
    this.view = null;
    this.drift = 0;
    this.talking = false;
    this.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  show(view) { this.view = view; this.drift = view.now - Date.now(); this.shade = shades(view.colour); }
  start() { if (!this.on) { this.on = true; const next = (now) => { if (!this.on) return; this.frame(now); requestAnimationFrame(next); }; requestAnimationFrame(next); } }
  stop() { this.on = false; }

  frame(now) {
    const { pen, view, shape, shade } = this;
    if (!view) return;
    pen.setTransform(this.canvas.width / shape.wide, 0, 0, this.canvas.height / shape.high, 0, 0);
    pen.fillStyle = INK; pen.fillRect(0, 0, shape.wide, shape.high);
    const glow = pen.createRadialGradient(shape.wide / 2, 0, 0, shape.wide / 2, 0, shape.wide * 0.75);
    glow.addColorStop(0, `${shade.main}70`); glow.addColorStop(1, `${shade.main}00`);
    pen.fillStyle = glow; pen.fillRect(0, 0, shape.wide, shape.high);
    this.heading();
    [0, 1].forEach((i) => (view.players[i] ? this.player(view.players[i], i, now) : this.empty(i)));
    this.mark(now);
    if (view.winners && !this.calm) this.confetti(now);
    this.board();
  }

  heading() {
    const { view, shape, shade } = this;
    const { step } = view;
    const round = step && `Round ${step.round + 1} of ${view.rounds}: ${step.title}`;
    const title = view.outline?.title ?? "";
    if (shape === SHAPES.wide) {
      this.words(title, 36, shape.title, 28, PAPER, { align: "left", face: "Unbounded", most: round ? 640 : 1200 });
      if (round) this.words(round, shape.wide - 36, shape.title - 2, 23, shade.bright, { align: "right", weight: 650, most: 520 });
    } else {
      this.words(title, shape.wide / 2, round ? 56 : 80, 36, PAPER, { face: "Unbounded", most: 656 });
      if (round) this.words(round, shape.wide / 2, 102, 27, shade.bright, { weight: 650, most: 656 });
    }
  }

  player(player, i, now) {
    const { pen, view, shade } = this;
    const [left, top, wide, high] = this.shape.panels[i];
    const ahead = view.winners?.includes(i) || view.result?.roundTo?.includes(i);
    pen.save();
    this.box(left, top, wide, high, 20); pen.clip();
    pen.fillStyle = player.ai ? shade.main : "#2a2033"; pen.fillRect(left, top, wide, high);
    const video = this.videos[i];
    if (video?.videoWidth) this.cover(video, left, top, wide, high);
    else if (player.ai) this.bars(left + wide / 2, top + high / 2 - 16, 190, shade.on, now);
    else this.words(player.name.slice(0, 1).toUpperCase(), left + wide / 2, top + high / 2 + 26, 120, shade.bright, { face: "Unbounded" });
    pen.restore();
    if (ahead) { pen.lineWidth = 8; pen.strokeStyle = shade.bright; this.box(left, top, wide, high, 20); pen.stroke(); }

    // Name, rounds won and points, on the picture like any other show.
    const y = top + high - 68;
    const [bar, text] = i === 0 ? [shade.main, shade.on] : [PAPER, INK];
    const gained = view.result?.points[i];
    const points = `${player.points}${gained ? `  +${gained}` : ""}`;
    const name = player.name + (player.here ? "" : " (away)");
    pen.font = "700 27px Onest, sans-serif"; const nameWide = Math.min(260, pen.measureText(name).width);
    pen.font = "800 27px Unbounded, sans-serif"; const pointsWide = pen.measureText(points).width;
    const all = nameWide + pointsWide + 58 + player.wins.length * 22;
    pen.fillStyle = bar; this.box(left + 16, y, all, 52, 14); pen.fill();
    this.words(name, left + 34, y + 36, 27, text, { align: "left", weight: 700, most: nameWide + 1 });
    player.wins.forEach((won, j) => { const x = left + 56 + nameWide + j * 22; pen.beginPath(); pen.arc(x, y + 26, 7, 0, 7); pen.lineWidth = 2.5; pen.strokeStyle = text; pen.stroke(); if (won) { pen.fillStyle = text; pen.fill(); } });
    this.words(points, left + 16 + all - 18, y + 36, 27, text, { align: "right", face: "Unbounded" });
    if (view.winners?.includes(i)) { pen.fillStyle = shade.bright; this.box(left + 16, top + 16, 166, 48, 14); pen.fill(); this.words("Winner", left + 99, top + 50, 25, INK, { face: "Unbounded" }); }
  }
  empty(i) {
    const { pen } = this;
    const [left, top, wide, high] = this.shape.panels[i];
    pen.setLineDash([12, 12]); pen.lineWidth = 3; pen.strokeStyle = "#8d7f99"; this.box(left + 2, top + 2, wide - 4, high - 4, 20); pen.stroke(); pen.setLineDash([]);
    this.words("Your guest goes here", left + wide / 2, top + high / 2 + 10, 28, PAPER, { weight: 650 });
  }

  /** The host: bars that move when it talks. While the clock is running it's the clock. */
  mark(now) {
    const { pen, view, shade } = this;
    const [x, y, size] = this.shape.mark;
    const clock = view.phase === "act" && view.until;
    if (!clock && view.players.some(({ ai }) => ai)) return;
    pen.fillStyle = INK; pen.beginPath(); pen.arc(x, y, size + 12, 0, 7); pen.fill();
    pen.fillStyle = shade.main; pen.beginPath(); pen.arc(x, y, size - 4, 0, 7); pen.fill();
    if (!clock) return this.bars(x, y, size, shade.on, now);
    const left = Math.max(0, view.until - Date.now() - this.drift);
    pen.lineWidth = 8; pen.lineCap = "round"; pen.strokeStyle = left < 5000 ? "#ff6270" : PAPER;
    pen.beginPath(); pen.arc(x, y, size + 3, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * left) / Math.max(1, view.until - view.began)); pen.stroke();
    this.words(String(Math.ceil(left / 1000)), x, y + 13, 36, shade.on, { face: "Unbounded" });
  }
  bars(x, y, wide, colour, now) {
    const { pen } = this;
    pen.lineWidth = wide / 9; pen.lineCap = "round"; pen.strokeStyle = colour;
    [0.18, 0.42, 0.7, 0.42, 0.18].forEach((tall, i) => {
      const half = (wide * tall * (this.talking && !this.calm ? 0.55 + 0.6 * Math.abs(Math.sin(now / 130 + i * 1.7)) : 1)) / 2;
      const at = x + (i - 2) * (wide / 4.6);
      pen.beginPath(); pen.moveTo(at, y - half); pen.lineTo(at, y + half); pen.stroke();
    });
  }

  /** What's going on, in words, so a recording makes sense with the sound off. */
  board() {
    const { pen, view, shade } = this;
    const { phase, step, line } = view;
    const [left, top, wide, high] = this.shape.board;
    const [middle, big] = [left + wide / 2, this.shape.size];
    pen.fillStyle = PAPER; this.box(left, top, wide, high, 20); pen.fill();
    const say = (words, more = {}) => this.words(words, middle, top + 20, 38 * big, INK, { weight: 650, most: wide - 80, lines: 5, middle: high - 40, ...more });
    const tile = (x, y, w, h, words, right) => { pen.fillStyle = right ? GREEN : "#2a2033"; this.box(x, y, w, h, 14); pen.fill(); this.words(words, x + w / 2, y + h / 2 + 10, 28 * big, PAPER, { weight: 650, most: w - 84 }); };
    const half = (wide - 52) / 2;
    const at = (i) => left + 20 + i * (half + 12);
    if (phase === "lobby") return say(view.outline?.hook ?? "Starting soon");
    if (phase === "writing") return say("Starting in a moment");
    if (step?.question && phase !== "intro") {
      const row = (high - 104) / 2 - 6;
      this.words(step.question.question, middle, top + 10, 31 * big, INK, { weight: 700, most: wide - 60, lines: 2, middle: 80 });
      step.question.options.forEach((option, i) => {
        const [x, y] = [at(i % 2), top + 92 + Math.floor(i / 2) * (row + 10)];
        tile(x, y, half, row, option, step.question.correct === i);
        step.picked.forEach((pick, who) => { if (pick !== i || step.question.correct === null) return; pen.fillStyle = who ? PAPER : shade.bright; pen.beginPath(); pen.arc(who ? x + half - 24 : x + 24, y + row / 2, 11, 0, 7); pen.fill(); });
      });
      return;
    }
    if (phase === "act" && step?.kind === "badly") {
      const last = step.guesses.slice(-3).map(({ words }) => `“${words}”`).join("  ");
      return say(step.clue ?? (last ? `Is it ${last}` : `${view.players[step.by].name} is explaining something, badly`));
    }
    if (phase === "act" && step?.clues) {
      const last = step.guesses.at(-1);
      this.words(`Clue ${step.clues.length} of 5, worth ${120 - 20 * step.clues.length}`, middle, top + 44, 25, "#5c4b69", { weight: 700 });
      if (last) this.words(`Not “${last.words}”`, middle, top + high - 22, 25, "#a01022", { weight: 650, most: wide - 80 });
      return this.words(step.clues.at(-1), middle, top + 54, 40 * big, INK, { weight: 700, most: wide - 80, lines: 4, middle: high - 110 });
    }
    if (phase === "act" && step?.product) return say(`${view.players[step.by].name} is selling: ${step.product}`);
    if (step?.figure && (phase === "act" || phase === "reveal")) {
      this.words(phase === "act" ? step.figure : line.words, middle, top + 12, 33 * big, INK, { weight: 700, most: wide - 70, lines: 4, middle: high - 108 });
      step.numbers.forEach((one, i) => tile(at(i), top + high - 84, half, 64, `${view.players[i].name}: ${one === null ? (phase === "act" ? "thinking" : "nothing") : phase === "act" ? "locked in" : one}`, view.result?.points[i]));
      return;
    }
    if (phase === "act" && step?.task) return say(step.task);
    if (phase === "judging") return say(step?.kind === "dare" ? "Let me look at those" : "Let me think about that");
    return say(line?.words ?? "");
  }

  confetti(now) {
    const { pen, shape, shade } = this;
    for (let i = 0; i < 46; i++) {
      const x = ((i * 197) % shape.wide) + Math.sin(now / 500 + i) * 18;
      const y = ((now * (0.1 + (i % 5) * 0.025) + i * 131) % (shape.high + 40)) - 20;
      pen.save(); pen.translate(x, y); pen.rotate(now / 400 + i); pen.fillStyle = i % 2 ? shade.bright : PAPER; pen.fillRect(-7, -4, 14, 8); pen.restore();
    }
  }
  box(x, y, wide, high, round) { this.pen.beginPath(); this.pen.roundRect(x, y, wide, high, round); }
  /** Fills the space and cuts off what sticks out. Not mirrored, so words people hold up can be read in the recording. */
  cover(video, left, top, wide, high) {
    const scale = Math.max(wide / video.videoWidth, high / video.videoHeight);
    const [w, h] = [video.videoWidth * scale, video.videoHeight * scale];
    this.pen.drawImage(video, left + (wide - w) / 2, top + (high - h) / 2, w, h);
  }
  words(text, x, y, size, colour, { align = "center", face = "Onest", weight = 800, most = 1200, lines = 1, middle = 0 } = {}) {
    const { pen } = this;
    pen.textAlign = align; pen.fillStyle = colour;
    let rows = [];
    // Smaller and smaller until it fits.
    for (let now = Math.round(size); now > 12; now -= 2) {
      pen.font = `${weight} ${now}px ${face}, sans-serif`;
      rows = [""];
      for (const word of text.split(" ")) { const longer = rows.at(-1) ? `${rows.at(-1)} ${word}` : word; if (rows.at(-1) && lines > 1 && pen.measureText(longer).width > most) rows.push(word); else rows[rows.length - 1] = longer; }
      size = now;
      if (rows.length <= lines && rows.every((row) => pen.measureText(row).width <= most) && (!middle || rows.length * size * 1.25 <= middle)) break;
    }
    const start = middle ? y + (middle - rows.length * size * 1.25) / 2 + size : y;
    rows.forEach((row, i) => pen.fillText(row, x, start + i * size * 1.25));
  }
}

/** For the front page. It's marked there as an example. */
export const SAMPLE = {
  colour: "#ff8c00", phase: "reveal", rounds: 3, now: Date.now(), winners: null, line: null, outline: { title: "Lagos on a Plate" },
  players: [{ name: "You", ai: false, points: 240, wins: [true, null, null], here: true }, { name: "Guest", ai: false, points: 185, wins: [false, null, null], here: true }],
  result: { points: [82, 0], roundTo: null },
  step: { kind: "quiz", round: 1, title: "Know Your Soup", question: { question: "Egusi soup is made with the seeds of which plant?", options: ["Melon", "Pumpkin", "Okra", "Cocoa"], correct: 0 }, picked: [0, 1] },
};
