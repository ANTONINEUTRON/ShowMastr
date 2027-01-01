import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { newContestant, type Contestant } from "./show.ts";

/** Everything Chip remembers, in one file on the Sprite's own disk, which is still there after it sleeps. */
export class Store {
  private readonly db: DatabaseSync;
  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS contestants (id TEXT PRIMARY KEY, state TEXT NOT NULL, seen INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS lines (hash TEXT PRIMARY KEY, owner TEXT NOT NULL, words TEXT NOT NULL, audio BLOB);
      CREATE INDEX IF NOT EXISTS lines_owner ON lines (owner);
      CREATE TABLE IF NOT EXISTS used (what TEXT NOT NULL, day TEXT NOT NULL, times INTEGER NOT NULL, PRIMARY KEY (what, day));`);
  }

  get(id: string): Contestant {
    const row = this.db.prepare("SELECT state FROM contestants WHERE id = ?").get(id) as { state: string } | undefined;
    return row ? (JSON.parse(row.state) as Contestant) : newContestant();
  }
  put(id: string, who: Contestant, now = Date.now()) {
    this.db.prepare("INSERT INTO contestants (id, state, seen) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET state = excluded.state, seen = excluded.seen").run(id, JSON.stringify(who), now);
  }
  /** Changes what's remembered without counting it as a visit. */
  amend(id: string, who: Contestant) { this.db.prepare("UPDATE contestants SET state = ? WHERE id = ?").run(JSON.stringify(who), id); }
  remove(id: string) {
    this.db.prepare("DELETE FROM lines WHERE owner = ?").run(id);
    this.db.prepare("DELETE FROM contestants WHERE id = ?").run(id);
  }
  removeUnseenSince(when: number) {
    this.db.prepare("DELETE FROM lines WHERE owner IN (SELECT id FROM contestants WHERE seen < ?)").run(when);
    return Number(this.db.prepare("DELETE FROM contestants WHERE seen < ?").run(when).changes);
  }
  seenSince(when: number) { return (this.db.prepare("SELECT id FROM contestants WHERE seen >= ?").all(when) as { id: string }[]).map(({ id }) => id); }

  /** Only lines Chip really said can be spoken, so nobody can use this as a free voice. */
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
  forgetUses(now = Date.now()) { this.db.prepare("DELETE FROM used WHERE day < ?").run(new Date(now).toISOString().slice(0, 10)); }
  shut() { this.db.close(); }
}
