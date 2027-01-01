import { Host } from "./host.ts";
import { Store } from "./store.ts";

/**
 * The Sprite wakes itself for this every morning. Chip looks at who dodged what and writes how he'll greet them, so
 * he's ready before they are. It also forgets anybody who hasn't been back for 30 days.
 */
const DAY = 86_400_000;
const MOST = 100;
export async function morning(store: Store, host: Host, now = Date.now()) {
  store.removeUnseenSince(now - 30 * DAY);
  store.forgetUses(now);
  let greeted = 0;
  for (const id of store.seenSince(now - 7 * DAY)) {
    const { dodged, coldOpen } = store.get(id);
    if (greeted >= MOST || coldOpen || dodged.length === 0) continue;
    const line = await host.coldOpen(dodged);
    // Read again: they may have been playing while Chip was writing.
    store.amend(id, { ...store.get(id), coldOpen: line });
    greeted++;
  }
  return greeted;
}
if (import.meta.main) {
  const store = new Store(process.env.DATA ?? "data/chip.db");
  console.log(`Chip wrote ${await morning(store, new Host())} greetings`);
  store.shut();
}
