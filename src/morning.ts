import { Host } from "./host.ts";
import { Store } from "./store.ts";

/**
 * The Sprite wakes itself for this every morning. Chip looks at who beat whom and writes how he'll talk each regular
 * into a rematch, so he's ready before they are. It also throws out yesterday's shows.
 */
const WEEK = 7 * 86_400_000;
const MOST = 100;
export async function morning(store: Store, host: Host, now = Date.now()) {
  store.tidy(now);
  let greeted = 0;
  for (const id of store.seenSince(now - WEEK)) {
    const { past, greeting } = store.seat(id);
    if (greeted >= MOST || greeting || past.length === 0) continue;
    const line = await host.greeting(past.slice(0, 3));
    // Read again: they may have been playing while Chip was writing.
    store.amendSeat(id, { ...store.seat(id), greeting: line });
    greeted++;
  }
  return greeted;
}
if (import.meta.main) {
  const store = new Store(process.env.DATA ?? "data/chip.db");
  console.log(`Chip wrote ${await morning(store, new Host())} greetings`);
  store.shut();
}
