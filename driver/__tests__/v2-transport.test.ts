/**
 * Unit tests for the v2 transport in opencode-driver.ts.
 *
 * Tests cover the response-validation wrapper (checkedFetch, reached
 * through v2Transport): the mis-versioned-server trap where an API
 * route answers with the web UI's HTML page (status 200), the 401
 * UnauthorizedError body, the bounded and control-character-escaped
 * body prefix, a non-2xx response that claims event-stream (the
 * stream bypass must not mask it), the empty 2xx body a void route
 * can return, basic auth, and the untouched pass-through of JSON and
 * 204 responses — with the server password never appearing in any
 * error — and cursor paging under the real server's rule that a
 * cursor cannot be combined with an order.
 *
 * The failure bodies mirror the recorded shapes in
 * driver/__tests__/fixtures/v2/ (old-path-*.json,
 * noauth-openapi-401.json).
 */

import { afterEach, describe, expect, test } from "bun:test"
import { v2Transport } from "../opencode-driver.ts"

/** The one-time server password, in the shape the real 2.6.6 prints. */
const PASSWORD = "v2-wrapper-test-token-" + "z".repeat(21)

/** The web page a mis-versioned server serves where JSON belongs. */
const OLD_PATH_HTML = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
${"x".repeat(6000)}
<p id="beyond">PAST-THE-4KIB-LIMIT</p>
</html>`

/** The 401 body the real server sends without auth (recorded). */
const UNAUTHORIZED_BODY = JSON.stringify({ _tag: "UnauthorizedError", message: "Authentication required" })

describe("v2 transport response validation", () => {
  let server: ReturnType<typeof Bun.serve> | undefined
  const authByRoute = new Map<string, string>()

  afterEach(() => {
    server?.stop(true)
    server = undefined
    authByRoute.clear()
  })

  /** Serve the routes and return the base URL; records auth headers. */
  function serve(routes: Record<string, () => Response>): string {
    server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: (req) => {
        const path = new URL(req.url).pathname
        authByRoute.set(path, req.headers.get("authorization") ?? "")
        const handler = routes[path]
        return handler ? handler() : new Response("not found", { status: 404 })
      },
    })
    return `http://127.0.0.1:${server.port}`
  }

  test("fails a 200 HTML page with method, path, content type, and a bounded prefix", async () => {
    const baseUrl = serve({
      "/api/info": () => new Response(OLD_PATH_HTML, { status: 200, headers: { "content-type": "text/html" } }),
    })
    const t = v2Transport(baseUrl, PASSWORD)

    const err = await t.health().catch((e: Error) => e)

    expect(err).toBeInstanceOf(Error)
    const msg = (err as Error).message
    expect(msg).toContain("returned non-JSON (text/html) for GET /api/info")
    expect(msg).toContain("<!doctype html>")
    // The prefix is control-character escaped (DRV-FR-003): the
    // multi-line body contributes no raw newline to the message.
    expect(msg).toContain("\\n")
    expect(msg).not.toMatch(/\n\s*<html/)
    // The prefix is bounded at 4 KiB: content past the limit never shows.
    expect(msg).not.toContain("PAST-THE-4KIB-LIMIT")
    // The password travels in a header, never in an error.
    expect(msg).not.toContain(PASSWORD)
  })

  test("fails a 401 JSON body with the status and the body prefix", async () => {
    const baseUrl = serve({
      "/api/config": () =>
        new Response(UNAUTHORIZED_BODY, { status: 401, headers: { "content-type": "application/json" } }),
    })
    const t = v2Transport(baseUrl, PASSWORD)

    const err = await t.configPlugins().catch((e: Error) => e)

    expect(err).toBeInstanceOf(Error)
    const msg = (err as Error).message
    expect(msg).toContain("GET /api/config")
    expect(msg).toContain("401")
    expect(msg).toContain("application/json")
    // The body prefix is JSON-escaped (DRV-FR-003): quotes arrive as
    // backslash-escaped quotes, never raw.
    expect(msg).toContain('\\"UnauthorizedError\\"')
    expect(msg).not.toContain(PASSWORD)
  })

  test("sends basic auth as opencode plus the password, and passes JSON and 204 through", async () => {
    const baseUrl = serve({
      "/api/agent": () =>
        Response.json({ location: { directory: "/tmp" }, data: [{ name: "build", mode: "primary" }] }),
      "/api/session/ses_1/command": () => new Response(null, { status: 204 }),
    })
    const t = v2Transport(baseUrl, PASSWORD)

    await expect(t.listAgents()).resolves.toEqual([{ name: "build", mode: "primary" }])
    await expect(t.sendCommand({ sessionID: "ses_1", command: "x", args: "" })).resolves.toBeUndefined()

    const auth = Buffer.from(`opencode:${PASSWORD}`).toString("base64")
    expect(authByRoute.get("/api/agent")).toBe(`Basic ${auth}`)
    expect(authByRoute.get("/api/session/ses_1/command")).toBe(`Basic ${auth}`)
  })

  test("passes a 2xx empty body with no content type through (void-route shape)", async () => {
    const baseUrl = serve({
      "/api/session/ses_1/command": () => new Response(null, { status: 200 }),
    })
    const t = v2Transport(baseUrl, PASSWORD)

    const err = await t.sendCommand({ sessionID: "ses_1", command: "x", args: "" }).catch((e: Error) => e)

    // The request reached the server with auth, and the wrapper let the
    // empty 2xx through: the rejection is the client's status-shape
    // rule (200 where 204 was declared), never the wrapper's non-JSON
    // label — removing the empty-body branch would flip this.
    expect(authByRoute.get("/api/session/ses_1/command")).toMatch(/^Basic /)
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).not.toContain("returned non-JSON")
  })

  test("fails a non-2xx response that claims event-stream, instead of masking it as a stream", async () => {
    const baseUrl = serve({
      "/api/event": () => new Response("nope", { status: 401, headers: { "content-type": "text/event-stream" } }),
    })
    const t = v2Transport(baseUrl, PASSWORD)

    const sub = await t.subscribeEvents()
    const err = await sub.stream[Symbol.asyncIterator]().next().then(
      () => null,
      (e: Error) => e,
    )

    // The wrapper fails the handshake fast with the DRV-FR-003 facts
    // (status, method, path); the SSE bypass never sees it.
    expect(err).toBeInstanceOf(Error)
    const msg = (err as Error).message
    expect(msg).toContain("GET /api/event")
    expect(msg).toContain("401")
    expect(msg).not.toContain(PASSWORD)
  })
})

describe("v2 transport paging", () => {
  let server: ReturnType<typeof Bun.serve> | undefined
  let queries: string[] = []

  afterEach(() => {
    server?.stop(true)
    server = undefined
    queries = []
  })

  /**
   * Serve the pages at one path, the way 2.6.6 does: every page that
   * holds data names a next cursor, so the last page is an empty one,
   * and a cursor sent together with an order is a 400.
   */
  function servePages(path: string, pages: unknown[][]): string {
    server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: (req) => {
        const url = new URL(req.url)
        if (url.pathname !== path) return new Response("not found", { status: 404 })
        queries.push(url.search)
        const cursor = url.searchParams.get("cursor")
        if (cursor && url.searchParams.has("order")) {
          return Response.json(
            { _tag: "InvalidCursorError", message: "Cursor cannot be combined with order" },
            { status: 400 },
          )
        }
        const index = cursor ? Number(cursor.replace("page-", "")) : 0
        const data = pages[index] ?? []
        return Response.json({ data, cursor: data.length > 0 ? { next: `page-${index + 1}` } : {} })
      },
    })
    return `http://127.0.0.1:${server.port}`
  }

  test("messages asks for ascending order once, then follows cursors alone", async () => {
    const baseUrl = servePages("/api/session/ses_1/message", [[{ id: "msg_1" }, { id: "msg_2" }], [{ id: "msg_3" }]])

    const messages = await v2Transport(baseUrl, PASSWORD).messages("ses_1")

    expect(messages).toEqual([{ id: "msg_1" }, { id: "msg_2" }, { id: "msg_3" }])
    expect(queries).toEqual(["?order=asc", "?cursor=page-1", "?cursor=page-2"])
  })

  test("children collects every page", async () => {
    const baseUrl = servePages("/api/session", [[{ id: "ses_a" }], [{ id: "ses_b" }]])

    const children = await v2Transport(baseUrl, PASSWORD).children("ses_1")

    expect(children).toEqual([{ id: "ses_a" }, { id: "ses_b" }])
    expect(queries).toHaveLength(3)
  })
})
