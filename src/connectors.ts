import { execFile } from "node:child_process";
import { promisify } from "node:util";

/**
 * The two outside services, reached through Sprites connectors. The gateway adds the key on its way out, so there is
 * no key in this code, on this disk or in this process.
 */
const run = promisify(execFile);
const WRITER = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
const VOICE = process.env.DEEPGRAM_VOICE ?? "aura-2-atlas-en";
/** Fixed, so the length of a line can be worked out from its size. */
export const BIT_RATE = 48_000;
const BUSY = [429, 500, 502, 503, 504];

type Service = "gemini" | "deepgram";
const found: Partial<Record<Service, { base: string | null; until: number }>> = {};

/** Asks the Sprite which gateway address it may use. A miss is asked again after a minute, in case it was only just allowed. */
async function gateway(service: Service): Promise<string | null> {
  const known = found[service];
  if (known && known.until > Date.now()) return known.base;
  const base = process.env[`${service.toUpperCase()}_GATEWAY`] ?? (await look(service));
  found[service] = { base, until: Date.now() + (base ? 3_600_000 : 60_000) };
  return base;
}
async function look(service: Service): Promise<string | null> {
  try {
    const { stdout } = await run("sprite-env", ["connectors", "find", service], { timeout: 10_000 });
    return gatewayIn(JSON.parse(stdout));
  } catch { return null; }
}
export function gatewayIn(answer: unknown): string | null {
  const { match, connector } = (answer ?? {}) as { match?: string; connector?: { gateway_base_url?: string } };
  return match === "connected" && connector?.gateway_base_url ? connector.gateway_base_url.replace(/\/+$/, "") : null;
}

async function call(service: Service, path: string, init: { type: string; body: string | Uint8Array<ArrayBuffer>; limit: number }) {
  const base = await gateway(service);
  if (!base) throw new Error(`no ${service} connector`);
  const until = AbortSignal.timeout(init.limit);
  const send = () => fetch(`${base}${path}`, { method: "POST", headers: { "content-type": init.type }, body: init.body, signal: until });
  let response = await send();
  if (BUSY.includes(response.status)) { await new Promise((done) => setTimeout(done, 1200)); response = await send(); }
  // Its own words could repeat somebody's list, so only the number is kept.
  if (!response.ok) throw new Error(`${service} answered ${response.status}`);
  return response;
}

/** `pictures` are JPEGs, in base64. */
export async function write(system: string, input: unknown, schema: object, limit = 25_000, pictures: string[] = []): Promise<unknown> {
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: JSON.stringify(input) }, ...pictures.map((data) => ({ inlineData: { mimeType: "image/jpeg", data } }))] }],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema, maxOutputTokens: 8000, temperature: 1 },
  };
  const response = await call("gemini", `/v1beta/models/${WRITER}:generateContent`, { type: "application/json", body: JSON.stringify(body), limit });
  const { candidates } = (await response.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
  return JSON.parse((candidates?.[0]?.content?.parts ?? []).filter(({ thought }) => !thought).map(({ text = "" }) => text).join(""));
}

/** The name is spelt for the eye, so it's read out as words. */
export async function speak(text: string): Promise<Uint8Array> {
  const response = await call("deepgram", `/v1/speak?model=${VOICE}&encoding=mp3&bit_rate=${BIT_RATE}`, { type: "application/json", body: JSON.stringify({ text: text.replaceAll("ShowMastr", "Show Master") }), limit: 15_000 });
  return new Uint8Array(await response.arrayBuffer());
}

export async function listen(audio: Uint8Array<ArrayBuffer>, type: string): Promise<string> {
  const response = await call("deepgram", "/v1/listen?model=nova-3&smart_format=true&language=en", { type, body: audio, limit: 25_000 });
  const heard = (await response.json()) as { results?: { channels?: { alternatives?: { transcript?: string }[] }[] } };
  return heard.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim() ?? "";
}

export const ready = async () => ({ gemini: (await gateway("gemini")) !== null, deepgram: (await gateway("deepgram")) !== null });
