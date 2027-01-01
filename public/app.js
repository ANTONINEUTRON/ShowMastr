import { Call } from "./call.js";
import { ear, nameFile, Sound, Tape } from "./sound.js";
import { SAMPLE, Television } from "./tv.js";

const $ = (id) => document.getElementById(id);
const CODE = /^#([\w-]{12})$/.exec(location.hash)?.[1];
const PHOTO = 640;
const GAMES = { badly: "Explain it badly", dare: "Do it on camera", quiz: "Quick quiz", clues: "Five clues", sell: "Sell it", closest: "Closest wins" };
const IDEAS = ["Nineties Nigerian music, with my co-host who swears they know every song", "Two founders find out who really understands startup jargon", "Football history, for a couple who support rival clubs", "Student life: hostel food, 8am lectures and terrible roommates", "Which of us knows our own city better?"];

let code = CODE ?? null;
let view = null;
let camera = null;
let tv = null;
let sound = null;
let call = null;
/** The whole show as it's being recorded, and a vertical tape of the step that's on. */
let tape = null;
let clip = null;
let clips = new Map();
/** What's handed over at the end: `{ film, clip }`, each with its file and address. */
let videos = null;
let tall = null;
let cutting = false;
let spoken = "";
/** Stops listening and hands over what was said. Only while this player is explaining. */
let listening = null;
let sentPhoto = "";

/* ---- Small helpers ---- */
async function api(what, body, type) {
  const raw = body instanceof Blob;
  const response = await fetch(`/api/${what}`, body && { method: "POST", headers: { "content-type": type ?? (raw ? body.type : "application/json") }, body: raw ? body : JSON.stringify(body) }).catch(() => { throw new Error("You seem to be offline. Check your connection and try again."); });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(answer.error ?? "Something broke. Please try again.");
  return answer;
}
const act = (what, body = {}) => api(`${what}/${code}`, body).then(() => true, (error) => { complain(error.message); return false; });
let quiet = 0;
function complain(words) { $("problem").textContent = words; $("problem").hidden = false; clearTimeout(quiet); quiet = setTimeout(() => { $("problem").hidden = true; }, 7000); }
function make(tag, about = {}, ...inside) { const one = Object.assign(document.createElement(tag), about); one.append(...inside.filter(Boolean)); return one; }
const button = (textContent, onclick, className = "big") => make("button", { type: "button", textContent, onclick, className });

/* ---- The front desk ---- */
const samples = [new Television($("sampleWide")), new Television($("sampleTall"), "tall")];
const paint = () => samples.forEach((one) => { one.show({ ...SAMPLE, colour: $("colour").value }); one.frame(0); });
void Promise.all([document.fonts.load("800 30px Unbounded"), document.fonts.load("650 30px Onest")]).then(paint);
$("colour").addEventListener("input", paint);
let shown = Math.floor(Math.random() * IDEAS.length);
$("example").addEventListener("click", () => { $("idea").value = IDEAS[shown++ % IDEAS.length]; $("example").textContent = "Another one"; });
try { $("name").value = localStorage.getItem("name") ?? ""; } catch { /* private window */ }

function desk(joining) {
  for (const one of document.querySelectorAll(".choices")) { one.hidden = joining; for (const field of one.querySelectorAll("textarea, select, input")) field.disabled = joining; }
  $("go").textContent = joining ? "Join the show" : "Plan my episode";
}
/** A show that's still being planned doesn't need the camera yet. */
let planned = false;
if (CODE) {
  try {
    const show = await api(`look/${CODE}`);
    if (show.full && !show.mine) throw new Error("This show already has its two players. Make your own!");
    planned = !["planning", "pitch"].includes(show.phase);
    desk(true);
    $("headline").textContent = show.mine ? `Back to ${show.title ?? "your episode"}` : `${show.by} wants you on ${show.title ?? "a game show"}`;
    $("lead").textContent = show.mine ? "Your episode is where you left it." : `${show.hook ?? ""} ${show.rounds} ${show.rounds === 1 ? "round" : "rounds"} on a video call, hosted by AI. You two play, and it takes a few minutes.`.trim();
  } catch (error) { complain(error.message); history.replaceState(null, "", "/"); code = null; }
} else {
  const { idea, past } = await api("me").catch(() => ({ past: [] }));
  $("next").hidden = !idea;
  $("next").querySelector("p").textContent = idea ?? "";
  $("next").querySelector("button").onclick = () => { $("idea").value = idea; $("idea").focus(); };
  $("past").hidden = past.length === 0;
  $("past").querySelector("ul").replaceChildren(...past.slice(0, 5).map((one) => make("li", {}, make("b", { textContent: one.title }), ` with ${one.with}, ${one.points[0]} to ${one.points[1]}`)));
}
$("forget").addEventListener("click", async () => { if (await api("forget", {}).catch((error) => complain(error.message))) { $("past").hidden = true; $("next").hidden = true; } });
addEventListener("hashchange", () => location.reload());

$("desk").addEventListener("submit", async (event) => {
  event.preventDefault();
  const about = { name: $("name").value, agreed: $("agreed").checked, idea: $("idea").value, game: $("game").value, rounds: Number($("rounds").value), colour: $("colour").value };
  $("go").disabled = true;
  // Made here, during the click, or the browser won't let the host talk.
  sound ??= new Sound();
  void sound.desk.resume();
  try {
    try { localStorage.setItem("name", about.name); } catch { /* private window */ }
    if (code) await api(`join/${code}`, about); else ({ code } = await api("open", about));
    history.replaceState(null, "", `#${code}`);
    if (planned) await openCamera();
    await enter();
  } catch (error) { complain(error.message); }
  $("go").disabled = false;
});

/* ---- The studio ---- */
async function enter() {
  $("home").hidden = true;
  $("studio").hidden = false;
  // Smaller pictures on a phone: it has enough to do.
  const small = matchMedia("(max-width: 40rem)").matches;
  if (small) Object.assign($("tv"), { width: 960, height: 540 });
  tv = new Television($("tv"));
  tall = new Television(make("canvas", small ? { width: 540, height: 960 } : { width: 720, height: 1280 }), "tall");
  tv.start();
  scrollTo(0, 0);
  const line = new EventSource(`/api/live/${code}`);
  line.addEventListener("show", ({ data }) => onShow(JSON.parse(data)));
  line.addEventListener("signal", ({ data }) => { const note = JSON.parse(data); if (!note.hello) call?.hear(note); else if (view?.me === 0) call?.hear(note); });
  line.onerror = () => { if (line.readyState === EventSource.CLOSED) complain("You’ve lost the show. Reload the page to come back."); };
  addEventListener("beforeunload", (event) => { if (tape || (videos && !videos.film.saved)) event.preventDefault(); });
}
async function openCamera() {
  if (camera) return;
  camera = await getCamera();
  $("mine").srcObject = camera;
  sound.add(camera);
}
async function getCamera() {
  const about = { audio: { echoCancellation: true, noiseSuppression: true }, video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" } };
  for (const wanted of [about, { audio: about.audio }, { video: about.video }]) try { return await navigator.mediaDevices.getUserMedia(wanted); } catch (error) { console.warn("Camera or microphone:", error?.name); }
  complain("No camera or microphone, so you’ll type instead. To change that, allow them for this page and reload.");
  return null;
}
const canSee = () => camera?.getVideoTracks()[0]?.readyState === "live";
const canHear = () => camera?.getAudioTracks()[0]?.readyState === "live";

function onShow(next) {
  const before = view;
  view = next;
  const { me, phase, players, line, step } = view;
  $("tv").hidden = ["planning", "pitch", "over"].includes(phase);
  for (const one of [tv, tall]) { one.videos = [0, 1].map((i) => (i === me ? $("mine") : players[i]?.ai ? null : $("theirs"))); one.show(view); }
  if (!call && players.length === 2 && !players[1].ai) call = new Call({ first: me === 0, stream: camera, send: (note) => act("signal", note), onStream(stream) { if ($("theirs").srcObject === stream) return; $("theirs").srcObject = stream; $("theirs").play().catch(() => {}); sound.add(stream); } });
  if (phase === "writing" && before?.phase !== "writing") roll();
  if (tape && phase === "intro" && clip?.step !== step.id) { cutClip(); tall.start(); try { clip = { step: step.id, tape: new Tape(tall.canvas, sound, 3_000_000) }; } catch (error) { console.warn("Recording the clip:", error); } }
  if (phase === "finale" || phase === "over") cutClip();
  if (line && line.words !== spoken && ["opening", "intro", "reveal", "finale"].includes(phase)) {
    spoken = line.words;
    $("caption").textContent = line.words;
    void sound.say(line.sound && `/api/sound/${code}/${line.sound}`, line.words, (on) => { tv.talking = on; tall.talking = on; });
  }
  if (phase === "over" && tape) void cut();
  takePart(before);
  // Keeps the box somebody is typing in, unless there's something new to do.
  const key = `${phase} ${step?.id} ${step?.picked.map((one) => one !== null)} ${step?.shown} ${step?.heard} ${step?.clues?.length} ${step?.waiting} ${step?.numbers[me]} ${players.length} ${videos?.film.url} ${cutting} ${view.notice} ${view.changesLeft}`;
  if (key !== $("panel").dataset.key) {
    const old = $("panel").querySelector("form input");
    $("panel").dataset.key = key;
    $("panel").className = `panel ${phase === "pitch" ? "plan" : phase === "over" ? "pack" : ""}`;
    $("panel").replaceChildren(...panel().filter(Boolean));
    const box = $("panel").querySelector("form input");
    // A new clue mustn't wipe out half a guess.
    if (old && box && old.placeholder && old.placeholder === box.placeholder) box.value = old.value;
  }
}

/** Both devices record, except a guest's phone, which has enough to do. */
function roll() {
  for (const one of Object.values(videos ?? {})) if (one) URL.revokeObjectURL(one.url);
  videos = null;
  clips = new Map();
  if (!globalThis.MediaRecorder || (view.me !== 0 && !matchMedia("(pointer: fine)").matches)) return;
  try { tape = new Tape($("tv"), sound); } catch (error) { console.warn("Recording:", error); }
}
function cutClip() {
  if (!clip) return;
  clips.set(clip.step, clip.tape.stop());
  clip = null;
}
async function cut() {
  const done = tape;
  tape = null;
  cutting = true;
  tall.stop();
  const { pack, outline } = view;
  const keep = (blob, title) => blob?.size ? { url: URL.createObjectURL(blob), name: nameFile(title, blob), size: blob.size, saved: false } : null;
  const [film, best] = await Promise.all([done.stop(), clips.get(String(pack?.best))]);
  clips.clear();
  cutting = false;
  videos = { film: keep(film, outline.title), clip: keep(best, `${outline.title} clip`) };
  if (!videos.film) { videos = null; complain("The recording didn’t work in this browser. Chrome, Edge and Safari can do it."); }
  onShow({ ...view, now: Date.now() + tv.drift });
}

/** What this player's microphone and camera do on their own as the show moves on. */
function takePart(before) {
  const { phase, step, me } = view;
  const mine = (step?.kind === "badly" || step?.kind === "sell") && step.by === me;
  if (phase === "act" && mine && !listening && !step.heard && canHear()) listening = { step: step.id, stop: ear(camera) };
  if (listening && (phase !== "act" || step.id !== listening.step)) void heard();
  if (step?.kind === "dare" && phase === "judging" && before?.phase === "act" && !step.shown[me]) void photo();
}
async function heard() {
  const { stop } = listening ?? {};
  listening = null;
  if (!stop) return;
  const words = await stop();
  await api(`hear/${code}`, words).catch((error) => console.warn("Listening:", error.message));
}
async function photo() {
  if (!canSee() || sentPhoto === view.step.id + spoken) return;
  sentPhoto = view.step.id + spoken;
  const video = $("mine");
  const scale = Math.min(1, PHOTO / video.videoWidth);
  const still = make("canvas", { width: Math.round(video.videoWidth * scale), height: Math.round(video.videoHeight * scale) });
  still.getContext("2d").drawImage(video, 0, 0, still.width, still.height);
  const file = await new Promise((done) => still.toBlob(done, "image/jpeg", 0.8));
  await api(`photo/${code}`, file).catch((error) => console.warn("Photo:", error.message));
}

/* ---- Under the television ---- */
function panel() {
  const { phase, step, me, players } = view;
  if (phase === "planning") return [make("div", { className: "busy", ariaHidden: "true" }, ...Array.from({ length: 5 }, () => make("i"))), make("h2", { textContent: "Planning your episode" }), make("p", { textContent: view.idea ?? "" })];
  if (phase === "pitch") return pitch();
  if (phase === "lobby") return lobby();
  if (phase === "over") return delivery();
  if (!step || phase === "finale") return [];
  if (phase === "judging") return [make("p", { textContent: "The host is judging." })];
  if (step.question) return phase === "intro" ? [make("h2", { textContent: step.question.question })] : [make("h2", { textContent: step.question.question }), make("div", { className: "options" }, ...step.question.options.map((option, i) => make("button", { type: "button", textContent: option, disabled: phase !== "act" || step.picked[me] !== null, className: [step.picked[me] === i && "mine", step.question.correct === i && "right"].filter(Boolean).join(" "), onclick: () => act("pick", { option: i }) })))];
  if (phase === "reveal") return [];
  if (step.kind === "dare") return dare();
  if (step.kind === "clues") return clues();
  if (step.kind === "closest") return closest();
  if (step.kind === "sell") return sell();
  return step.by === me ? explain() : guess(players[step.by]);
}

/** The plan, for the creator to approve. No questions or answers in it, because they play too. */
function pitch() {
  const { outline, notice, changesLeft } = view;
  const title = make("input", { id: "title", value: outline.title, maxLength: 60, required: true, autocomplete: "off" });
  const ok = make("button", { className: "big", textContent: "Approve and invite my guest" });
  const form = make("form", { async onsubmit(event) { event.preventDefault(); ok.disabled = true; await openCamera(); if (!(await act("approve", { title: title.value }))) ok.disabled = false; } },
    make("label", { htmlFor: "title", textContent: "Here’s your episode" }), title, make("p", { textContent: outline.hook }),
    make("ol", {}, ...outline.rounds.map((one) => make("li", {}, make("b", { textContent: one.title }), make("span", { textContent: GAMES[one.kind] }), make("p", { textContent: one.about })))),
    make("p", { textContent: "You’re playing too, so the questions stay secret until the show." }), make("div", { className: "row" }, ok));
  const wish = make("textarea", { id: "wish", rows: 1, maxLength: 300, placeholder: "Make round two about drinks" });
  const tweak = changesLeft > 0 && make("div", { className: "tweak" }, make("label", { htmlFor: "wish", textContent: "Want it different?" }), make("div", {}, wish, button("Change it", async (event) => { const one = event.currentTarget; if (!wish.value.trim()) return wish.focus(); one.disabled = true; if (!(await act("change", { words: wish.value }))) one.disabled = false; }, "quiet")));
  return [notice && make("p", { className: "notice", textContent: notice }), form, tweak];
}

function lobby() {
  const guest = view.players[1];
  const told = view.notice && make("p", { className: "notice", textContent: view.notice });
  if (view.me !== 0) return [make("h2", { textContent: `You’re in. Waiting for ${view.players[0].name} to start.` }), make("p", { textContent: "Check you can see and hear each other." })];
  if (guest) return [told, make("h2", { textContent: `${guest.name} is here!` }), make("p", { textContent: "Check you can see and hear each other. Keep this page open: it’s recording the show." }), make("div", { className: "row" }, button("Start the show", start))];
  const link = location.href;
  const share = button(navigator.share ? "Send the invite" : "Copy the invite", async () => {
    try { if (navigator.share) await navigator.share({ title: view.outline.title, text: `Come on my show, ${view.outline.title}.`, url: link }); else { await navigator.clipboard.writeText(link); share.textContent = "Copied"; } } catch (error) { if (error.name !== "AbortError") complain("Select the link and copy it instead."); }
  });
  return [told, make("h2", { textContent: "Invite your guest" }), make("p", { textContent: "They don’t need an account. Only the first person with this link gets in." }), make("span", { className: "link", textContent: link }), make("div", { className: "row" }, share, button("No guest? Play the host", start, "quiet"))];
}
const start = (event) => { event.currentTarget.disabled = true; const one = event.currentTarget; void act("start", { alone: view.players.length < 2 }).then((went) => { if (!went) one.disabled = false; }); };

function typed(placeholder, name, send) {
  const box = make("input", { placeholder, maxLength: 200, autocomplete: "off", required: true, ariaLabel: placeholder });
  const form = make("form", { onsubmit(event) { event.preventDefault(); const words = box.value; box.value = ""; send(words, form); } }, box, make("button", { className: "big", textContent: name }));
  setTimeout(() => { if (view.phase === "act") box.focus({ preventScroll: true }); });
  return form;
}
function explain() {
  const { secret, heard: done } = view.step;
  const about = [make("p", { className: "thing", textContent: secret.thing }), make("p", { textContent: `Explain it badly. Don’t say: ${[secret.thing, ...secret.banned].join(", ")}.` })];
  if (view.phase !== "act") return about;
  if (done) return [...about, make("p", { textContent: "Got it." })];
  return [...about, talk("Type your explanation")];
}
/** Talking, with typing for anybody without a microphone. */
const talk = (placeholder) => (canHear() ? make("div", { className: "row" }, button("I’m done talking", (event) => { event.currentTarget.disabled = true; void heard(); })) : typed(placeholder, "Send", (words) => act("say", { words })));
function sell() {
  const { product, by } = view.step;
  const about = make("p", { className: "thing", textContent: product });
  if (by !== view.me) return [about, make("p", { textContent: `${view.players[by].name} has 30 seconds to sell it.` })];
  return [about, make("p", { textContent: "Sell it out loud. The host decides if it’s a deal." }), view.phase === "act" && talk("Type your pitch")].filter(Boolean);
}
function clues() {
  const { clues: out, waiting } = view.step;
  if (view.phase !== "act") return [make("h2", { textContent: "Get ready to guess." })];
  return [make("ol", { className: "clues" }, ...out.map((clue) => make("li", { textContent: clue }))), waiting ? make("p", { textContent: "Not that. You can guess again at the next clue." }) : typed("What is it?", "Guess", (words) => act("guess", { words }))];
}
function closest() {
  const { figure, numbers } = view.step;
  const about = make("h2", { textContent: figure });
  if (view.phase !== "act") return [about];
  if (numbers[view.me] !== null) return [about, make("p", { textContent: `Locked in: ${numbers[view.me]}` })];
  const form = typed("Your number", "Lock it in", (words) => act("number", { words }));
  form.querySelector("input").inputMode = "decimal";
  return [about, form];
}
function guess({ name }) {
  if (view.phase !== "act") return [make("h2", { textContent: `Get ready to guess.` })];
  return [make("h2", { textContent: view.step.clue ?? `What is ${name} on about?` }), typed("Your guess", "Guess", (words) => act("guess", { words }))];
}
function dare() {
  const { task, shown } = view.step;
  const about = [make("h2", { textContent: task })];
  if (view.phase !== "act") return about;
  if (shown[view.me]) return [...about, make("p", { textContent: "Got your photo. Hold that thought." })];
  if (canSee()) return [...about, make("p", { textContent: "Your photo is taken when the clock runs out." }), make("div", { className: "row" }, button("Take it now", (event) => { event.currentTarget.disabled = true; void photo(); }))];
  return [...about, typed("No camera? Say what you’re doing", "Send", (words) => act("tell", { words }))];
}

/** Everything they came for: the video, the clip, and what to write with them. */
function delivery() {
  const { players, winners, me, pack } = view;
  const won = winners.length > 1 ? "It’s a tie." : winners.includes(me) ? "You won." : `${players[winners[0]].name} won.`;
  const film = (one, name, about) => one && make("section", {}, make("h3", { textContent: name }), make("video", { src: one.url, controls: true, playsInline: true, preload: "metadata", ariaLabel: name }), make("a", { className: "big", href: one.url, download: one.name, textContent: about, onclick() { one.saved = true; } }));
  const copy = (words, name) => { const one = button(name, async () => { try { await navigator.clipboard.writeText(words); one.textContent = "Copied"; } catch { complain("Select the words and copy them instead."); } }, "quiet"); return one; };
  const tags = pack?.tags.map((one) => `#${one}`).join(" ");
  const about = videos ? "The videos are only on this device, so save them before you leave." : tape || cutting ? "Getting your videos ready…" : me === 0 ? "There’s no recording of this one." : `${players[0].name} has the videos. Ask for a copy.`;
  return [
    make("h2", { textContent: `${won} ${videos ? "Your episode is ready." : ""}` }), make("p", { className: "notes", textContent: about }),
    film(videos?.film, "Full episode", "Save the episode"), film(videos?.clip, "Best moment", "Save the clip"),
    pack && make("section", { className: "post" }, make("h3", { textContent: "To post with it" }), make("p", {}, make("b", { textContent: pack.title })), make("p", { textContent: pack.caption }), make("p", { textContent: tags }), make("div", { className: "row" }, copy(pack.title, "Copy title"), copy(`${pack.caption}\n\n${tags}`, "Copy caption"))),
    make("div", { className: "row" }, me === 0 && button("Play it again, new questions", (event) => { if (videos && !videos.film.saved && !confirm("You haven’t saved the episode yet. Play again and lose it?")) return; start(event); }, "quiet"), make("a", { className: "quiet", href: "/", textContent: "Make another show" })),
  ];
}
