import { Call } from "./call.js";
import { ear, Sound, Tape } from "./sound.js";
import { draw, SAMPLE } from "./sweater.js";
import { Television } from "./tv.js";

const $ = (id) => document.getElementById(id);
const CODE = /^#([\w-]{12})$/.exec(location.hash)?.[1];
const PHOTO = 640;
const names = { mix: "a bit of everything", badly: "Explain it badly", dare: "Do it on camera", quiz: "Quick quiz", clues: "Five clues", sell: "Sell it", closest: "Closest wins" };

let code = CODE ?? null;
let view = null;
let camera = null;
let tv = null;
let sound = null;
let call = null;
let tape = null;
let recording = null;
let spoken = "";
/** Stops listening and hands over what was said. Only while this player is explaining. */
let listening = null;
let sentPhoto = "";

/* ---- Small helpers ---- */
async function api(what, body, type) {
  const raw = body instanceof Blob;
  const response = await fetch(`/api/${what}`, body && { method: "POST", headers: { "content-type": type ?? (raw ? body.type : "application/json") }, body: raw ? body : JSON.stringify(body) }).catch(() => { throw new Error("The line went dead. Check your connection and try again."); });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(answer.error ?? "The set fell down. Please try again.");
  return answer;
}
const act = (what, body = {}) => api(`${what}/${code}`, body).then(() => true, (error) => { complain(error.message); return false; });
let quiet = 0;
function complain(words) { $("problem").textContent = words; $("problem").hidden = false; clearTimeout(quiet); quiet = setTimeout(() => { $("problem").hidden = true; }, 7000); }
function make(tag, about = {}, ...inside) { const one = Object.assign(document.createElement(tag), about); one.append(...inside.filter(Boolean)); return one; }
const button = (textContent, onclick, className = "big") => make("button", { type: "button", textContent, onclick, className });

/* ---- The front desk ---- */
draw($("sample"), SAMPLE);
try { $("name").value = localStorage.getItem("name") ?? ""; } catch { /* private window */ }
if (CODE) {
  try {
    const show = await api(`look/${CODE}`);
    $("choices").hidden = true;
    $("headline").replaceChildren(show.mine ? "Back to " : `${show.by} wants to `, make("em", { textContent: show.mine ? "your show." : "beat you." }));
    $("lead").textContent = `${names[show.game][0].toUpperCase()}${names[show.game].slice(1)}, ${show.rounds} ${show.rounds === 1 ? "round" : "rounds"}${show.theme ? `, all about ${show.theme}` : ""}. Chip Tinsel hosts and judges, on camera. The winner wears the sweater.`;
    $("go").textContent = "Walk into the studio";
    if (show.full && !show.mine) throw new Error("This studio is full. Start your own show!");
  } catch (error) { complain(error.message); history.replaceState(null, "", "/"); code = null; $("choices").hidden = false; $("go").textContent = "Open the studio"; }
} else {
  const { greeting, past } = await api("me").catch(() => ({ past: [] }));
  $("greeting").hidden = !greeting;
  $("greeting").textContent = greeting ?? "";
  $("past").hidden = past.length === 0;
  $("past").querySelector("ul").replaceChildren(...past.slice(0, 5).map((one) => make("li", { textContent: `${one.won ? "You beat" : "You lost to"} ${one.with}, ${one.points[0]} to ${one.points[1]}` })));
}
$("forget").addEventListener("click", async () => { if (await api("forget", {}).catch((error) => complain(error.message))) { $("past").hidden = true; $("greeting").hidden = true; } });
addEventListener("hashchange", () => location.reload());

$("desk").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData($("desk"));
  const about = { name: $("name").value, agreed: $("agreed").checked, game: form.get("game"), rounds: Number(form.get("rounds")), theme: $("theme").value };
  $("go").disabled = true;
  // Made here, during the click, or the browser won't let Chip talk.
  sound ??= new Sound();
  void sound.desk.resume();
  try {
    try { localStorage.setItem("name", about.name); } catch { /* private window */ }
    if (code) await api(`join/${code}`, about); else ({ code } = await api("open", about));
    history.replaceState(null, "", `#${code}`);
    await enter();
  } catch (error) { complain(error.message); }
  $("go").disabled = false;
});

/* ---- The studio ---- */
async function enter() {
  camera ??= await getCamera();
  $("mine").srcObject = camera;
  sound.add(camera);
  $("home").hidden = true;
  $("studio").hidden = false;
  const small = matchMedia("(max-width: 40rem)").matches;
  if (small) Object.assign($("tv"), { width: 960, height: 540 });
  await Promise.all([document.fonts.load("800 30px Unbounded"), document.fonts.load("650 30px Onest")]);
  tv = new Television($("tv"), [null, null]);
  tv.start();
  scrollTo(0, 0);
  const line = new EventSource(`/api/live/${code}`);
  line.addEventListener("show", ({ data }) => onShow(JSON.parse(data)));
  line.addEventListener("signal", ({ data }) => { const note = JSON.parse(data); if (!note.hello) call?.hear(note); else if (view?.me === 0) call?.hear(note); });
  line.onerror = () => { if (line.readyState === EventSource.CLOSED) complain("You've lost the studio. Reload the page to walk back in."); };
  addEventListener("beforeunload", (event) => { if (tape || (recording && !recording.saved)) event.preventDefault(); });
}
async function getCamera() {
  const about = { audio: { echoCancellation: true, noiseSuppression: true }, video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" } };
  for (const wanted of [about, { audio: about.audio }, { video: about.video }]) try { return await navigator.mediaDevices.getUserMedia(wanted); } catch (error) { console.warn("Camera or microphone:", error?.name); }
  complain("Chip can't see or hear you, so you'll type instead. To change that, allow the camera for this page and reload.");
  return null;
}
const canSee = () => camera?.getVideoTracks()[0]?.readyState === "live";
const canHear = () => camera?.getAudioTracks()[0]?.readyState === "live";

function onShow(next) {
  const before = view;
  view = next;
  const { me, phase, players, line, step } = view;
  tv.videos = [0, 1].map((i) => (i === me ? $("mine") : players[i]?.chip ? null : $("theirs")));
  tv.show(view);
  if (!call && players.length === 2 && !players[1].chip) call = new Call({ first: me === 0, stream: camera, send: (note) => act("signal", note), onStream(stream) { if ($("theirs").srcObject === stream) return; $("theirs").srcObject = stream; $("theirs").play().catch(() => {}); sound.add(stream); } });
  if (phase === "writing" && before?.phase !== "writing") roll();
  if (line && line.words !== spoken && ["opening", "intro", "reveal", "finale"].includes(phase)) {
    spoken = line.words;
    $("caption").textContent = line.words;
    void sound.say(line.sound && `/api/sound/${code}/${line.sound}`, line.words, (on) => { tv.talking = on; });
  }
  if (phase === "over" && tape) void cut();
  takePart(before);
  // Keeps the box somebody is typing in, unless there's something new to do.
  const key = `${phase} ${step?.id} ${step?.picked.map((one) => one !== null)} ${step?.shown} ${step?.heard} ${step?.clues?.length} ${step?.waiting} ${step?.numbers[me]} ${players.length} ${recording?.url}`;
  if (key !== $("panel").dataset.key) { 
    const old = $("panel").querySelector("form input");
    $("panel").dataset.key = key;
    $("panel").replaceChildren(...panel());
    const box = $("panel").querySelector("form input");
    // A new clue mustn't wipe out half a guess.
    if (old && box && old.placeholder === box.placeholder) box.value = old.value;
  }
}

/** Both devices record, except a guest's phone, which has enough to do. */
function roll() {
  recording = null;
  if (!globalThis.MediaRecorder || (view.me !== 0 && !matchMedia("(pointer: fine)").matches)) return;
  try { tape = new Tape($("tv"), sound); } catch (error) { console.warn("Recording:", error); }
}
async function cut() {
  const done = tape;
  tape = null;
  const file = await done.stop();
  recording = { file, url: URL.createObjectURL(file), saved: false };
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
  if (phase === "lobby") return lobby();
  if (phase === "over") return goodbye();
  if (!step || phase === "finale") return phase === "finale" && view.winners.includes(me) ? [make("h2", { textContent: "You won! Put your head through the hole." })] : [];
  if (phase === "judging") return [make("p", { textContent: "Chip is judging." })];
  if (step.question) return phase === "intro" ? [make("h2", { textContent: step.question.question })] : [make("h2", { textContent: step.question.question }), make("div", { className: "options" }, ...step.question.options.map((option, i) => make("button", { type: "button", textContent: option, disabled: phase !== "act" || step.picked[me] !== null, className: [step.picked[me] === i && "mine", step.question.correct === i && "right"].filter(Boolean).join(" "), onclick: () => act("pick", { option: i }) })))];
  if (phase === "reveal") return [];
  if (step.kind === "dare") return dare();
  if (step.kind === "clues") return clues();
  if (step.kind === "closest") return closest();
  if (step.kind === "sell") return sell();
  return step.by === me ? explain() : guess(players[step.by]);
}

function lobby() {
  const friend = view.players[1];
  if (view.me !== 0) return [make("h2", { textContent: `You’re in. Waiting for ${view.players[0].name} to start.` }), make("p", { textContent: "Check you can see and hear each other." })];
  if (friend) return [make("h2", { textContent: `${friend.name} is here!` }), make("p", { textContent: "Check you can see and hear each other. Keep this page open: it’s recording the show." }), make("div", { className: "row" }, button("Start the show", start))];
  const link = location.href;
  const share = button(navigator.share ? "Send the invite" : "Copy the invite", async () => {
    try { if (navigator.share) await navigator.share({ title: "Symbal ShowMastr", text: "I bet I can beat you.", url: link }); else { await navigator.clipboard.writeText(link); share.textContent = "Copied"; } } catch (error) { if (error.name !== "AbortError") complain("Select the link and copy it instead."); }
  });
  return [make("h2", { textContent: "Invite your friend" }), make("p", { textContent: "They don’t need an account. Only the first person with this link gets in." }), make("span", { className: "link", textContent: link }), make("div", { className: "row" }, share, button("Play against Chip instead", start, "quiet"))];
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
  if (done) return [...about, make("p", { textContent: "Chip heard that." })];
  return [...about, talk("Type your terrible explanation")];
}
/** Talking, with typing for anybody without a microphone. */
const talk = (placeholder) => (canHear() ? make("div", { className: "row" }, button("I’m done talking", (event) => { event.currentTarget.disabled = true; void heard(); })) : typed(placeholder, "Send", (words) => act("say", { words })));
function sell() {
  const { product, by } = view.step;
  const about = make("p", { className: "thing", textContent: product });
  if (by !== view.me) return [about, make("p", { textContent: `${view.players[by].name} has 30 seconds to sell it.` })];
  return [about, make("p", { textContent: "Make Chip want it. Out loud, no shame." }), view.phase === "act" && talk("Type your pitch")].filter(Boolean);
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
  if (shown[view.me]) return [...about, make("p", { textContent: "Chip has your entry. Hold that thought." })];
  if (canSee()) return [...about, make("p", { textContent: "Your photo is taken when the clock runs out." }), make("div", { className: "row" }, button("Take it now", (event) => { event.currentTarget.disabled = true; void photo(); }))];
  return [...about, typed("No camera? Say what you’re doing", "Show Chip", (words) => act("tell", { words }))];
}

function goodbye() {
  const { players, winners, me } = view;
  const won = winners.includes(me);
  const save = recording && make("a", { className: "big", href: recording.url, download: recording.file.name, textContent: "Save the recording", onclick() { recording.saved = true; } });
  const about = tape ? "Developing the film…" : recording ? `It’s only on this device, so save it before you leave. ${Math.max(1, Math.round(recording.file.size / 1e6))} MB.` : `${players[0].name} has the recording. Ask nicely.`;
  return [make("h2", { textContent: winners.length > 1 ? "A tie. You both wear it." : won ? "You won. We’re so sorry about the sweater." : `${players[winners[0]].name} won. You keep your dignity.` }), make("p", { textContent: about }), make("div", { className: "row" }, save, me === 0 && button("Play again", (event) => { if (recording && !recording.saved && !confirm("You haven’t saved the recording yet. Play again and lose it?")) return; start(event); }, "quiet"), make("a", { className: "quiet", href: "/", textContent: "New show" }))];
}
