import { Host } from "./host.ts";
import { Store } from "./store.ts";

/**
 * The Sprite wakes itself for this every morning. ShowMastr looks at what each creator has made lately and has an idea
 * for their next episode ready before they're back. It also throws out yesterday's shows.
 */
const WEEK = 7 * 86_400_000;
const MOST = 100;
export async function morning(store: Store, host: Host, now = Date.now()) {
  store.tidy(now);
  let ideas = 0;
  for (const id of store.seenSince(now - WEEK)) {
    const { past, idea } = store.seat(id);
    if (ideas >= MOST || idea || past.length === 0) continue;
    const next = await host.nextIdea(past.slice(0, 5));
    if (!next) continue;
    // Read again: they may have been playing in the meantime.
    store.amendSeat(id, { ...store.seat(id), idea: next });
    ideas++;
  }
  return ideas;
}
if (import.meta.main) {
  const store = new Store(process.env.DATA ?? "data/shows.db");
  console.log(`${await morning(store, new Host())} new ideas`);
  store.shut();
}
