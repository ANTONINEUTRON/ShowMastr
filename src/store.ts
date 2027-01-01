import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Room, Seat } from "./studio.ts";

/** Every show and every creator's past episodes, in one file on the Sprite's own disk, which is still there after it sleeps. */
export class Store {
  private readonly db: DatabaseSync;
  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS seats (id TEXT PRIMARY KEY, state TEXT NOT NULL, seen INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, state TEXT NOT NULL, changed INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS lines (hash TEXT PRIMARY KEY, owner TEXT NOT NULL, words TEXT NOT NULL, audio BLOB);
      CREATE INDEX IF NOT EXISTS lines_owner ON lines (owner);
      CREATE TABLE IF NOT EXISTS used (what TEXT NOT NULL, day TEXT NOT NULL, times INTEGER NOT NULL, PRIMARY KEY (what, day));`);
  }

  seat(id: string): Seat {
    const row = this.db.prepare("SELECT state FROM seats WHERE id = ?").get(id) as { state: string } | undefined;
    const known = row && (JSON.parse(row.state) as Seat);
    return known && "idea" in known ? known : { past: [], used: [], idea: null };
  }
  keepSeat(id: string, seat: Seat, now = Date.now()) {
    this.db.prepare("INSERT INTO seats (id, state, seen) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET state = excluded.state, seen = excluded.seen").run(id, JSON.stringify(seat), now);
  }
  /** Changes what's remembered without counting it as a visit. */
  amendSeat(id: string, seat: Seat) { this.db.prepare("UPDATE seats SET state = ? WHERE id = ?").run(JSON.stringify(seat), id); }
  seenSince(when: number) { return (this.db.prepare("SELECT id FROM seats WHERE seen >= ?").all(when) as { id: string }[]).map(({ id }) => id); }
  forgetSeat(id: string) { this.db.prepare("DELETE FROM seats WHERE id = ?").run(id); }

  room(code: string): Room | null {
    const row = this.db.prepare("SELECT state FROM rooms WHERE code = ?").get(code) as { state: string } | undefined;
    const known = row && (JSON.parse(row.state) as Room);
    // One from before shows had a plan can't be played any more.
    return known && "outline" in known ? known : null;
  }
  keepRoom(room: Room, now = Date.now()) {
    this.db.prepare("INSERT INTO rooms (code, state, changed) VALUES (?, ?, ?) ON CONFLICT (code) DO UPDATE SET state = excluded.state, changed = excluded.changed").run(room.code, JSON.stringify(room), now);
  }
  /** Shows go after a day, and people who haven't been back after 30. */
  tidy(now: number, day = 86_400_000) {
    this.db.prepare("DELETE FROM lines WHERE owner NOT IN (SELECT code FROM rooms WHERE changed >= ?)").run(now - day);
    this.db.prepare("DELETE FROM rooms WHERE changed < ?").run(now - day);
    this.db.prepare("DELETE FROM seats WHERE seen < ?").run(now - 30 * day);
    this.db.prepare("DELETE FROM used WHERE day < ?").run(new Date(now).toISOString().slice(0, 10));
  }

  /** Only lines the host really said can be spoken, so nobody can use this as a free voice. */
  addLine(owner: string, words: string): string {
    const hash = createHash("sha256").update(`${owner}\n${words}`).digest("hex").slice(0, 32);
    this.db.prepare("INSERT OR IGNORE INTO lines (hash, owner, words) VALUES (?, ?, ?)").run(hash, owner, words);
    return hash;
  }
  line(owner: string, hash: string) { return this.db.prepare("SELECT words, audio FROM lines WHERE hash = ? AND owner = ?").get(hash, owner) as { words: string; audio: Uint8Array | null } | undefined; }
  keepAudio(hash: string, audio: Uint8Array) { this.db.prepare("UPDATE lines SET audio = ? WHERE hash = ?").run(audio, hash); }

  /** Counts one more use today. False, and not counted, once the limit is reached. */
  use(what: string, limit: number, now = Date.now()): boolean {
    const day = new Date(now).toISOString().slice(0, 10);
    const { times } = this.db.prepare("INSERT INTO used (what, day, times) VALUES (?, ?, 1) ON CONFLICT (what, day) DO UPDATE SET times = times + 1 RETURNING times").get(what, day) as { times: number };
    return times <= limit;
  }
  shut() { this.db.close(); }
}
