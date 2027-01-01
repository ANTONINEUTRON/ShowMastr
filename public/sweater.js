/** The sweater, drawn one stitch at a time. */
const ACROSS = 64;
const DOWN = 56;
const SIZE = 12;
const YARN = { R: "#e0182d", G: "#12a45a", W: "#fff8ef", Y: "#ffc93c", B: "#2d7dff", P: "#ff6ec7", O: "#ff8c00", K: "#1d1524", N: "#8f4e20" };
const WOOL = "#d9c6a5";
const BEHIND = ["#b3123a", "#0b6b3f", "#5a1a94", "#0f4c9e", "#a34a00", "#93246f"];
const TRIM = ["#e0182d", "#12a45a", "#ffc93c", "#ff6ec7", "#ff8c00", "#8b2be2"];

/** Which stitches exist: a boxy body, a round neck and two arms hanging off it. */
function inside(x, y) {
  const mid = ACROSS / 2 - 0.5;
  if (y < 3 && Math.abs(x - mid) > 13) return false;
  if (((x - mid) / 8) ** 2 + ((y + 1) / 6) ** 2 < 1) return false;
  const shoulder = Math.max(0, 5 - y) * 2.2;
  if (Math.abs(x - mid) < 21 - Math.max(0, shoulder - 4)) return true;
  if (y < 3 || y > 42) return false;
  const inner = y < 14 ? 20 : 20.5 + (y - 14) * 0.13;
  const outer = Math.min(31.6, 22 + (y - 3) * 1.1);
  return Math.abs(x - mid) >= inner && Math.abs(x - mid) <= outer;
}

const spots = (count) => {
  const rows = count <= 3 ? [count] : [Math.ceil(count / 2), Math.floor(count / 2)];
  return rows.flatMap((many, row) => {
    const wide = many * SIZE + (many - 1);
    const left = Math.round((ACROSS - wide) / 2);
    return Array.from({ length: many }, (_, i) => ({ x: left + i * (SIZE + 1), y: rows.length === 1 ? 18 : 9 + row * 18 }));
  });
};

function stitch(pen, x, y, wide, high, colour) {
  const left = x * wide;
  const top = y * high;
  const shade = ((x * 7 + y * 13) % 5) * 0.025;
  for (const side of [0, 1]) {
    pen.beginPath();
    const a = left + (side ? wide - 0.4 : 0.4);
    const b = left + wide / 2;
    pen.moveTo(a, top - high * 0.28);
    pen.lineTo(b, top + high * 0.42);
    pen.lineTo(b, top + high * 1.12);
    pen.lineTo(a, top + high * 0.52);
    pen.closePath();
    pen.fillStyle = colour;
    pen.fill();
    pen.fillStyle = side ? `rgb(0 0 0 / ${0.16 + shade})` : `rgb(255 255 255 / ${0.12 - shade})`;
    pen.fill();
  }
}

function ground(x, y, done, count) {
  const loud = done.filter(Boolean).length;
  const cuff = y > 39 && Math.abs(x - 31.5) > 21;
  if (y >= DOWN - 5 || cuff) return x % 2 ? (loud ? "#e0182d" : "#b9a37e") : loud ? "#fff8ef" : "#cdb890";
  if (((x - 31.5) / 10) ** 2 + ((y + 1) / 8) ** 2 < 1) return loud ? "#12a45a" : "#b9a37e";
  const bands = count <= 3 ? [12, 33, 40] : [23, 42, 46];
  const band = bands.findIndex((at) => y >= at && y < at + 3);
  if (band >= 0 && loud > band) return (x + (y % 3)) % 4 < 2 ? TRIM[(band * 2) % 6] : TRIM[(band * 2 + 1) % 6];
  if (Math.abs(x - 31.5) > 20.5 && loud > 1) return Math.floor(y / 4) % 2 ? TRIM[Math.min(5, loud)] : WOOL;
  return WOOL;
}

/** `patches` has one place for each round: its pattern once it's over, or null. `until` leaves the last patch unfinished. */
export function draw(canvas, patches, { newest = -1, until = SIZE * SIZE } = {}) {
  const pen = canvas.getContext("2d");
  const wide = canvas.width / ACROSS;
  const high = canvas.height / (DOWN + 1);
  const places = spots(patches.length);
  const before = patches.map((one, i) => (i === newest && until < SIZE * SIZE ? null : one));
  pen.clearRect(0, 0, canvas.width, canvas.height);
  for (let y = DOWN - 1; y >= 0; y--) for (let x = 0; x < ACROSS; x++) {
    if (!inside(x, y)) continue;
    const i = places.findIndex((at) => x >= at.x && x < at.x + SIZE && y >= at.y && y < at.y + SIZE);
    let colour = ground(x, y, before, patches.length);
    if (i >= 0) {
      const [px, py] = [x - places[i].x, y - places[i].y];
      const reached = i !== newest || (SIZE - 1 - py) * SIZE + px < until;
      const edge = px === 0 || py === 0 || px === SIZE - 1 || py === SIZE - 1;
      if (patches[i] && reached) colour = YARN[patches[i][py][px]] ?? BEHIND[i % 6];
      else colour = edge && (px + py) % 2 ? "#a48c64" : WOOL;
    }
    stitch(pen, x, y + 0.4, wide, high, colour);
  }
}

/** Knits the newest patch in, bottom row first. */
export function knit(canvas, patches, newest) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return draw(canvas, patches);
  const began = performance.now();
  const frame = (now) => {
    const until = Math.min(SIZE * SIZE, Math.floor((now - began) / 12));
    draw(canvas, patches, { newest, until });
    if (until < SIZE * SIZE) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

export async function picture(canvas, title, below) {
  await document.fonts.load("800 40px Unbounded");
  const card = Object.assign(document.createElement("canvas"), { width: 1080, height: 1080 });
  const pen = card.getContext("2d");
  const sky = pen.createRadialGradient(540, 420, 60, 540, 540, 800);
  sky.addColorStop(0, "#6a1fa8");
  sky.addColorStop(1, "#0d0416");
  pen.fillStyle = sky;
  pen.fillRect(0, 0, 1080, 1080);
  for (let i = 0; i < 27; i++) for (const [x, y] of [[20 + i * 40, 22], [20 + i * 40, 1058], [22, 20 + i * 40], [1058, 20 + i * 40]]) {
    pen.beginPath(); pen.arc(x, y, 9, 0, 7); pen.fillStyle = TRIM[(i * 5) % 6]; pen.fill();
  }
  pen.drawImage(canvas, 100, 190, 880, 700);
  pen.textAlign = "center";
  pen.fillStyle = "#ffc93c"; pen.font = "800 62px Unbounded"; pen.fillText(title, 540, 140, 960);
  pen.fillStyle = "#fbf7fc"; pen.font = "600 38px Onest"; pen.fillText(below, 540, 980, 960);
  return new Promise((done) => card.toBlob(done, "image/png"));
}

export const COAL = ["............", "............", "....KKKK....", "..KKKWKKKK..", ".KKWKKKKKKK.", ".KKKKKKKKKK.", "KKKKKKKWKKKK", "KKKKKKKKKKKK", "KKWKKKKKKKKK", ".KKKKKKKKKK.", "..KKKKKKKK..", "............"];
/** Hanging in the window: a tree, a present, a heart, a star, a snowman and a lump of coal. */
export const SAMPLE = [
  ["............", ".....YY.....", ".....GG.....", "....GGGG....", "....RGGY....", "...GGGGGG...", "...GYGGRG...", "..GGGGGGGG..", "..RGGYGGGR..", ".GGGGGGGGGG.", ".....NN.....", ".....NN....."],
  ["............", "..RR....RR..", ".R..RYYR..R.", "..RRRYYRRR..", "PPPPPYYPPPPP", "PPPPPYYPPPPP", "YYYYYYYYYYYY", "PPPPPYYPPPPP", "PPPPPYYPPPPP", "PPPPPYYPPPPP", "PPPPPYYPPPPP", "............"],
  ["............", "..RR....RR..", ".RWRR..RRRR.", "RWRRRRRRRRRR", "RRRRRRRRRRRR", "RRRRRRRRRRRR", ".RRRRRRRRRR.", "..RRRRRRRR..", "...RRRRRR...", "....RRRR....", ".....RR.....", "............"],
  [".....YY.....", ".....YY.....", "....YYYY....", "YYYYYYYYYYYY", ".YYKYYYYKYY.", "..YYYYYYYY..", "...YYKKYY...", "..YYYYYYYY..", "..YYYYYYYY..", ".YYY....YYY.", ".YY......YY.", "............"],
  ["....WWWW....", "...WKWWKW...", "...WWOOWW...", "....WWWW....", "..RRRRRRRR..", "...WWWWWW...", "N.WWWKWWWW.N", ".NWWWWWWWWN.", "..WWWKWWWW..", "..WWWWWWWW..", "...WWWWWW...", "............"],
  COAL,
];
