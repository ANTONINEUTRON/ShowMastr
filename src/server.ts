import { makeApp } from "./app.ts";
import { Store } from "./store.ts";

const port = Number(process.env.PORT ?? 8080);
const store = new Store(process.env.DATA ?? "data/shows.db");
const app = makeApp({ store, pace: Number(process.env.PACE ?? 1) }).listen(port, "0.0.0.0", () => console.log(`On air on ${port}`));
process.on("SIGTERM", () => { app.close(() => { store.shut(); process.exit(0); }); app.closeAllConnections(); });
