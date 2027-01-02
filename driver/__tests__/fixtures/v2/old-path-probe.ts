// Follow-up probe for opencode-ai 2.6.6 wire ground truth (task 1.1).
//
// The main recording run (record.ts, same directory) captured the /api
// surface from the real server. This probe records three things that run
// left unverified, against the same installed binary in the same project
// directory:
//
//   1. what paths OUTSIDE /api return — including /session and /event,
//      which the v1 SDK calls (old paths);
//   2. what an /api route returns without credentials (401);
//   3. with V2_PW set, the resolved GET /api/config — the permission rule
//      the recording server actually enforced.
//
// Every old-path and noauth probe is unauthenticated by design. V2_PW is
// the server's one-time password (printed on stdout at startup); like
// record.ts, it arrives via env and is never written to an artifact.
//
// Run while a 2.6.6 server listens on the port below:
//   bun driver/__tests__/fixtures/v2/old-path-probe.ts
import fs from "node:fs"
import path from "node:path"

const BASE = process.env.V2_BASE ?? "http://127.0.0.1:4766"
const OUT = import.meta.dir
const PW = process.env.V2_PW

type Envelope = {
  status: number
  contentType: string | null
  body: unknown
  text: string
}

const TEXT_CAP = 8192

async function probe(p: string, auth?: string): Promise<Envelope> {
  const headers: Record<string, string> = auth === undefined ? {} : { authorization: auth }
  const res = await fetch(BASE + p, { headers })
  const text = await res.text()
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    json = { _raw: text.slice(0, 2000) }
  }
  return {
    status: res.status,
    contentType: res.headers.get("content-type"),
    body: json,
    text: text.length > TEXT_CAP ? text.slice(0, TEXT_CAP) + "\n<TRUNCATED>" : text,
  }
}

function save(name: string, envelope: Envelope): void {
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(envelope, null, 1) + "\n")
}

async function main(): Promise<void> {
  const probes: readonly { name: string; path: string }[] = [
    { name: "old-path-root.json", path: "/" },
    { name: "old-path-session.json", path: "/session" },
    { name: "old-path-event.json", path: "/event" },
    { name: "noauth-api-session.json", path: "/api/session" },
  ]
  for (const { name, path: p } of probes) {
    const envelope = await probe(p) // unauthenticated by design
    save(name, envelope)
    console.log(`${p} -> ${envelope.status} ${envelope.contentType ?? "(no content-type)"}`)
  }

  if (PW !== undefined) {
    const auth = "Basic " + Buffer.from(`opencode:${PW}`).toString("base64")
    const envelope = await probe("/api/config", auth)
    save("config-followup.json", envelope)
    console.log(`/api/config -> ${envelope.status} ${envelope.contentType ?? "(no content-type)"}`)
  }
}

void main()
