/** The two browsers send each other video directly. The server only passes on the notes that let them find each other. */
const SERVERS = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];

export class Call {
  /** `first`: this side makes the offer. `send` passes a note to the other player, and is done once it's delivered. */
  constructor({ first, stream, send, onStream }) {
    Object.assign(this, { first, stream, onStream });
    // One at a time each way: a note that overtakes another is useless.
    this.incoming = Promise.resolve();
    this.outgoing = Promise.resolve();
    this.send = (note) => { this.outgoing = this.outgoing.then(() => send(note)).catch(warn); };
    if (first) this.dial(crypto.randomUUID()); else this.send({ hello: true });
  }
  /** Every attempt has its own name, so an answer to an older one is ignored. */
  dial(attempt) {
    this.link?.close();
    const link = new RTCPeerConnection({ iceServers: SERVERS });
    Object.assign(this, { link, attempt });
    for (const kind of ["audio", "video"]) {
      const track = this.stream?.getTracks().find((one) => one.kind === kind);
      if (track) link.addTrack(track, this.stream); else if (this.first) link.addTransceiver(kind, { direction: "recvonly" });
    }
    link.onicecandidate = ({ candidate }) => { if (candidate) this.send({ attempt, candidate: candidate.toJSON() }); };
    link.ontrack = ({ streams: [stream] }) => { if (stream) this.onStream(stream); };
    link.onconnectionstatechange = () => { if (link === this.link && link.connectionState === "failed" && this.first) setTimeout(() => { if (link === this.link) this.dial(crypto.randomUUID()); }, 3000); };
    // An answer can be back before this browser has finished getting ready for it.
    if (this.first) this.ready = link.createOffer().then(async (offer) => { this.send({ attempt, description: { type: offer.type, sdp: offer.sdp } }); await link.setLocalDescription(offer); }).catch(warn);
  }
  hear(note) { this.incoming = this.incoming.then(() => this.take(note)).catch(warn); }
  async take({ hello, attempt, description, candidate }) {
    if (hello) { if (this.first) this.dial(crypto.randomUUID()); return; }
    if (description?.type === "offer") {
      this.dial(attempt);
      const { link } = this;
      await link.setRemoteDescription(description);
      const answer = await link.createAnswer();
      this.send({ attempt, description: { type: answer.type, sdp: answer.sdp } });
      await link.setLocalDescription(answer);
    } else if (attempt !== this.attempt) return;
    else if (description) { await this.ready; await this.link.setRemoteDescription(description); }
    else if (candidate) await this.link.addIceCandidate(candidate);
  }
}
const warn = (error) => console.warn("The video call:", error);
