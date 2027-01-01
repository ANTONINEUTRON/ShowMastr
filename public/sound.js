/** Chip's voice, and the mix that goes into the recording: both players and Chip. */
export class Sound {
  constructor() {
    this.desk = new AudioContext();
    this.mix = this.desk.createMediaStreamDestination();
    this.turn = 0;
  }
  add(stream) { if (stream?.getAudioTracks().length) this.desk.createMediaStreamSource(stream).connect(this.mix); }
  /** Reads a line out. A newer line cuts it off. */
  async say(url, words, onTalking) {
    const mine = ++this.turn;
    this.quiet();
    onTalking(true);
    try {
      if (!url) await this.own(words);
      else {
        const answer = await fetch(url);
        if (!answer.ok) throw new Error(`the voice answered ${answer.status}`);
        const buffer = await this.desk.decodeAudioData(await answer.arrayBuffer());
        if (mine !== this.turn) return;
        await this.desk.resume();
        const source = Object.assign(this.desk.createBufferSource(), { buffer });
        source.connect(this.desk.destination);
        source.connect(this.mix);
        this.now = source;
        await new Promise((done) => { source.onended = done; source.start(); });
      }
    } catch (error) { console.warn("Chip's voice:", error); }
    if (mine === this.turn) onTalking(false);
  }
  quiet() { try { this.now?.stop(); } catch { /* it hadn't started */ } this.now = null; globalThis.speechSynthesis?.cancel(); }
  /** When the server has no voice, the browser's own. It can't be recorded, but the words are on the screen. */
  own(words) {
    if (!globalThis.speechSynthesis) return;
    return new Promise((done) => speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(words.replaceAll("ShowMastr", "Show Master")), { rate: 1.12, pitch: 1.1, lang: "en-US", onend: done, onerror: done })));
  }
}

const TYPES = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
export class Tape {
  constructor(canvas, sound) {
    const picture = canvas.captureStream(30);
    this.type = TYPES.find((one) => MediaRecorder.isTypeSupported(one)) ?? "";
    this.parts = [];
    this.machine = new MediaRecorder(new MediaStream([...picture.getVideoTracks(), ...sound.mix.stream.getAudioTracks()]), { mimeType: this.type, videoBitsPerSecond: 3_500_000, audioBitsPerSecond: 128_000 });
    this.machine.ondataavailable = ({ data }) => { if (data.size) this.parts.push(data); };
    this.machine.start(1000);
  }
  /** The finished recording, as a file. */
  async stop() {
    if (this.machine.state !== "inactive") await new Promise((done) => { this.machine.onstop = done; this.machine.stop(); });
    const type = this.type.split(";")[0] || "video/webm";
    return new File(this.parts, `symbal-showmastr.${type.endsWith("mp4") ? "mp4" : "webm"}`, { type });
  }
}

/** Only what one player says while they explain something. */
export function ear(stream) {
  const track = stream?.getAudioTracks()[0];
  if (!track || !globalThis.MediaRecorder) return null;
  const parts = [];
  const machine = new MediaRecorder(new MediaStream([track]), { audioBitsPerSecond: 32_000 });
  machine.ondataavailable = ({ data }) => parts.push(data);
  machine.start();
  return () => new Promise((done) => { machine.onstop = () => done(new Blob(parts, { type: machine.mimeType || "audio/webm" })); if (machine.state === "inactive") machine.onstop(); else machine.stop(); });
}
