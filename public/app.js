import { COAL, draw, knit, picture, SAMPLE } from "./sweater.js";

const $ = (id) => document.getElementById(id);
const EXAMPLE = "Reply to my landlord about the leaking kitchen tap, do the dishes, book a haircut, write the intro for Monday's presentation, call grandma";
const LONGEST_TALK = 60_000;

let seat = { show: null, dodged: [], wardrobe: [], coldOpen: null };
/** How far this device's clock is from the server's. */
let drift = 0;
/** The round whose result is on screen, until they go on. */
let result = null;
let ticking = 0;

/* ---- Talking to the server ---- */
async function api(what, body) {
  const response = await fetch(`/api/${what}`, body && { method: "POST", headers: { "content-type": body instanceof Blob ? body.type : "application/json" }, body: body instanceof Blob ? body : JSON.stringify(body) })
    .catch(() => { throw new Error("The line went dead. Check your connection and try again."); });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(answer.error ?? "The set fell down. Please try again.");
  return answer;
}
async function act(what, body, button, waiting) {
  const label = button?.textContent;
  if (button) { button.disabled = true; if (waiting) button.textContent = waiting; }
  $("problem").hidden = true;
  try {
    seat = await api(what, body);
    drift = seat.now - Date.now();
    return true;
  } catch (error) { complain(error.message); return false; } finally { if (button) { button.disabled = false; button.textContent = label; } }
}
let quiet = 0;
function complain(words) {
  $("problem").textContent = words;
  $("problem").hidden = false;
  clearTimeout(quiet);
  quiet = setTimeout(() => { $("problem").hidden = true; }, 7000);
}

/* ---- Chip's voice ---- */
let voiced = localStorage.getItem("voice") !== "off";
const player = new Audio();
let turn = 0;
/** Says lines one after another. A newer call cuts the older one off. */
async function say(...lines) {
  const mine = ++turn;
  hush();
  for (const line of lines.filter(Boolean)) {
    if (mine !== turn) return;
    $("bubble").textContent = line.words;
    if (voiced) { talking(true); await voice(line); if (mine === turn) talking(false); } else if (lines.length > 1) await new Promise((done) => setTimeout(done, 1200 + line.words.length * 45));
  }
}
const talking = (on) => document.querySelectorAll(".host .chip").forEach((one) => one.classList.toggle("talking", on));
function hush() { player.pause(); player.dispatchEvent(new Event("hushed")); globalThis.speechSynthesis?.cancel(); talking(false); }
async function voice({ words, sound }) {
  try {
    player.src = `/api/say/${sound}`;
    await player.play();
    await new Promise((done) => { for (const end of ["ended", "error", "hushed"]) player.addEventListener(end, done, { once: true }); });
  } catch (error) {
    // Cut off or not allowed to play yet: stay quiet. No voice from the server: use the browser's own.
    if (error.name !== "NotSupportedError" || !globalThis.speechSynthesis) return;
    await new Promise((done) => {
      const own = Object.assign(new SpeechSynthesisUtterance(words), { rate: 1.08, pitch: 1.15, lang: "en-US", onend: done, onerror: done });
      speechSynthesis.speak(own);
    });
  }
}

/* ---- Small helpers ---- */
function make(tag, about = {}, ...inside) {
  const one = Object.assign(document.createElement(tag), about);
  one.append(...inside.filter((part) => part !== null && part !== false));
  return one;
}
const roundNow = () => seat.show?.rounds.find(({ status }) => status === "playing") ?? seat.show?.rounds.find(({ status }) => status === "waiting");
const patches = () => seat.show.rounds.map(({ status, pattern }) => (status === "done" ? pattern : status === "skipped" ? COAL : null));
const today = () => { const now = new Date(); return new Date(now - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };

/* ---- What's on screen ---- */
function render({ knitted } = {}) {
  clearInterval(ticking);
  $("home").hidden = seat.show !== null;
  $("show").hidden = seat.show === null;
  if (!seat.show) return home();
  const { rounds, points } = seat.show;
  $("points").textContent = points;
  $("progress").textContent = `· ${rounds.filter(({ status }) => status === "done").length} of ${rounds.length} done`;
  $("sweater").ariaLabel = `Your sweater so far: ${rounds.map(({ task, status }) => `${task}, ${status === "done" ? "knitted in" : status === "skipped" ? "a lump of coal" : "still to come"}`).join("; ")}`;
  if (knitted === undefined) draw($("sweater"), patches()); else knit($("sweater"), patches(), knitted);
  const shown = rounds.find(({ id }) => id === result);
  $("card").replaceChildren(...(shown ? resultCard(shown) : seat.show.over ? finaleCard() : roundNow().status === "playing" ? playingCard(roundNow()) : doorCard(roundNow())));
}

function home() {
  $("cold").hidden = !seat.coldOpen;
  $("cold").textContent = seat.coldOpen?.words ?? "";
  $("dodged").hidden = seat.dodged.length === 0;
  $("dodged").replaceChildren(make("span", { textContent: "Chip remembers you dodged:" }), ...seat.dodged.map((task) => make("button", { type: "button", textContent: `+ ${task}`, onclick(event) { add(task); event.currentTarget.remove(); } })));
  $("wardrobe").hidden = seat.wardrobe.length === 0;
  $("wardrobe").querySelector(".rack").replaceChildren(...seat.wardrobe.map((old) => {
    const canvas = make("canvas", { width: 352, height: 280 });
    draw(canvas, old.patterns);
    return make("figure", {}, canvas, make("figcaption", { textContent: `${new Date(`${old.day}T12:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${old.points} points` }));
  }));
}
function add(task) { const box = $("list"); box.value = box.value.trim() ? `${box.value.trim()}, ${task}` : task; }

const numbered = (round) => make("p", { className: "round", textContent: `Round ${seat.show.rounds.indexOf(round) + 1} of ${seat.show.rounds.length}` });

function doorCard(round) {
  const go = make("button", { className: "big", type: "button", textContent: "Play this round", async onclick() { if (await act("play", { round: round.id }, go)) { hush(); $("bubble").textContent = "Your head start is on the card. Go, go, go!"; render(); focusCard(); } } });
  return [numbered(round), make("h1", { textContent: round.title }), make("p", { className: "task", textContent: round.task }), make("p", { className: "won", textContent: `${round.minutes} minutes on the clock. You’re playing for: ${round.prize}.` }), make("div", { className: "row" }, go, skipButton(round))];
}
function skipButton(round) {
  const button = make("button", { className: "quiet", type: "button", textContent: "Skip it and take the coal", onclick: () => finish("skip", { round: round.id }, button) });
  return button;
}

function playingCard(round) {
  const clock = make("p", { className: "clock", role: "timer" });
  const ends = round.startedAt + round.minutes * 60_000;
  let warned = Date.now() + drift > ends;
  const tick = () => {
    const left = Math.ceil((ends - Date.now() - drift) / 1000);
    const [minutes, seconds] = [Math.floor(Math.abs(left) / 60), Math.abs(left) % 60];
    clock.textContent = `${left < 0 ? "+" : ""}${minutes}:${String(seconds).padStart(2, "0")}`;
    clock.classList.toggle("late", left < 0);
    if (left <= 0 && !warned) { warned = true; say(round.late); }
  };
  tick();
  ticking = setInterval(tick, 500);
  const copy = make("button", { className: "quiet", type: "button", textContent: "Copy", async onclick() { try { await navigator.clipboard.writeText(round.headStart.text); copy.textContent = "Copied"; } catch { complain("This browser won’t let Chip copy. Select the text instead."); } } });
  const proof = make("input", { id: "proof", maxLength: 400, autocomplete: "off", required: true, placeholder: "Sent it. He’s coming Thursday." });
  const done = make("button", { className: "big", textContent: "Done!" });
  const form = make("form", { onsubmit(event) { event.preventDefault(); finish("done", { round: round.id, proof: proof.value }, done, "Chip is thinking…"); } },
    make("label", { htmlFor: "proof", textContent: round.appealed ? "Try once more. What did you do?" : "Finished? Tell Chip what you did." }), proof, make("div", { className: "row" }, done, skipButton(round)));
  return [numbered(round), make("h1", { textContent: round.title }), make("p", { className: "task", textContent: round.task }), clock, make("div", { className: "start" }, make("h2", { textContent: round.headStart.title }), make("pre", { textContent: round.headStart.text.replace(/^[-*] /gm, "• ") }), copy), form];
}

async function finish(what, body, button, waiting) {
  if (!(await act(what, body, button, waiting))) return;
  const place = seat.show.rounds.findIndex(({ id }) => id === body.round);
  const round = seat.show.rounds[place];
  if (round.status === "playing") { render(); say(round.verdict); return $("proof").focus(); }
  result = round.id;
  render({ knitted: place });
  say(round.verdict);
  focusCard();
}

function resultCard(round) {
  const done = round.status === "done";
  const next = make("button", { className: "big", type: "button", textContent: seat.show.over ? "See the finished sweater" : "Next round", onclick() { result = null; render(); say(seat.show.over ? seat.show.finale : roundNow().intro); focusCard(); } });
  return [numbered(round), make("p", { className: "points", textContent: done ? `+${round.points}` : "Coal" }), make("p", { className: "task", textContent: round.task }), make("p", { className: "won", textContent: done ? `You’ve won: ${round.prize}. It’s being knitted into your sweater.` : "One lump, knitted in for ever. Chip will bring this up again." }), make("div", { className: "row" }, next)];
}

function finaleCard() {
  const { rounds, points } = seat.show;
  const done = rounds.filter(({ status }) => status === "done").length;
  const take = make("button", { className: "big", type: "button", textContent: "Take the sweater home", async onclick() {
    const file = new File([await picture($("sweater"), "I survived Sleigh My Day", `${done} of ${rounds.length} done. ${points} points. Zero taste.`)], "my-ugly-sweater.png", { type: "image/png" });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
    const link = make("a", { href: URL.createObjectURL(file), download: file.name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  } });
  const again = make("button", { className: "quiet", type: "button", textContent: "Plan another show", onclick() { hush(); seat = { ...seat, show: null }; render(); scrollTo(0, 0); $("list").focus(); } });
  return [make("p", { className: "round", textContent: "That’s our show" }), make("h1", { textContent: done ? "It’s hideous. It’s yours." : "It’s all coal. It’s yours." }), make("p", { className: "points", textContent: points }), make("p", { className: "task", textContent: `${done} of ${rounds.length} done` }), make("div", { className: "row" }, take, again)];
}
function focusCard() {
  const heading = $("card").querySelector("h1, .points");
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  if ($("card").getBoundingClientRect().top < 0) $("show").scrollIntoView();
}

/* ---- The front desk ---- */
$("list-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!(await act("start", { list: $("list").value, day: today() }, $("go"), "Chip is writing your show…"))) return;
  $("list").value = "";
  result = null;
  render();
  scrollTo(0, 0);
  say(seat.show.opening, seat.show.rounds[0].intro);
  focusCard();
});
$("example").addEventListener("click", () => { $("list").value = EXAMPLE; $("go").focus(); });
$("leave").addEventListener("click", async () => { if (confirm("Erase your shows, your sweaters and everything Chip remembers about you?") && (await act("leave", {}, $("leave")))) { hush(); $("list").value = ""; render(); } });
const showVoice = () => { $("sound").ariaPressed = String(voiced); $("sound").textContent = `Chip’s voice: ${voiced ? "on" : "off"}`; };
$("sound").addEventListener("click", () => { voiced = !voiced; localStorage.setItem("voice", voiced ? "on" : "off"); showVoice(); if (!voiced) hush(); });

let recorder = null;
$("talk").hidden = !(navigator.mediaDevices?.getUserMedia && globalThis.MediaRecorder);
$("talk").addEventListener("click", async () => {
  if (recorder) return recorder.stop();
  let microphone;
  try { microphone = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return complain("Chip can’t reach your microphone. You can type it instead."); }
  hush();
  const parts = [];
  recorder = new MediaRecorder(microphone, { audioBitsPerSecond: 32_000 });
  const limit = setTimeout(() => recorder?.stop(), LONGEST_TALK);
  recorder.ondataavailable = ({ data }) => parts.push(data);
  recorder.onstop = async () => {
    clearTimeout(limit);
    const { mimeType } = recorder;
    recorder = null;
    microphone.getTracks().forEach((track) => track.stop());
    $("talk").disabled = true;
    $("talk").textContent = "Listening back…";
    try { const { heard } = await api("listen", new Blob(parts, { type: mimeType || "audio/webm" })); if (heard) add(heard); else complain("Chip heard nothing. Try again, a bit louder."); } catch (error) { complain(error.message); }
    $("talk").disabled = false;
    $("talk").textContent = "Say it instead";
  };
  recorder.start();
  $("talk").textContent = "Stop, that’s everything";
});

showVoice();
draw($("sample"), SAMPLE);
if (await fetch("/api/show").then((response) => response.json()).then((answer) => { seat = answer; drift = answer.now - Date.now(); return true; }).catch(() => false)) {
  render();
  if (seat.show) $("bubble").textContent = seat.show.over ? seat.show.finale.words : roundNow().status === "playing" ? "Clock’s still running, superstar." : roundNow().intro.words;
}
