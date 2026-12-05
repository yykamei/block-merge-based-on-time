import { EventEmitter } from "node:events"
import type { ClientRequest, IncomingMessage } from "node:http"
import * as https from "node:https"
import { DateTime } from "luxon"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fetchCalendar } from "../src/fetch-holidays.mts"

vi.mock("node:https", () => ({ get: vi.fn() }))

class FakeRequest extends EventEmitter {}

class FakeResponse extends EventEmitter {
  statusCode = 200
  statusMessage = "OK"
  destroy = vi.fn()
}

const now = DateTime.fromISO("2026-06-01T00:00:00Z")
const options = { apiKey: "test-key", now }

const get = vi.mocked(https.get)

let request: FakeRequest
let response: FakeResponse

beforeEach(() => {
  vi.clearAllMocks()
  request = new FakeRequest()
  response = new FakeResponse()
  // `https.get` is overloaded; this mock implements the (url, options, callback) form.
  get.mockImplementation((_url, _options, callback) => {
    const onResponse = callback as unknown as (res: IncomingMessage) => void
    onResponse(response as unknown as IncomingMessage)
    return request as unknown as ClientRequest
  })
})

describe("fetchCalendar", () => {
  it("parses holiday entries", async () => {
    const promise = fetchCalendar("Japan", "calendar-id", options)

    response.emit("data", JSON.stringify({ items: [{ start: { date: "2026-01-01" } }] }))
    response.emit("end")

    await expect(promise).resolves.toEqual([{ region: "Japan", date: "2026-01-01" }])
  })

  it("sends the API key and period", () => {
    fetchCalendar("Japan", "calendar id", options)

    const requestedUrl = get.mock.calls[0]?.[0] as URL
    expect(requestedUrl.searchParams.get("key")).toBe("test-key")
    expect(requestedUrl.searchParams.get("timeZone")).toBe("UTC")
    expect(requestedUrl.searchParams.get("timeMin")).toBe(now.startOf("year").toString())
  })

  it("rejects non-200 responses", async () => {
    response.statusCode = 500
    response.statusMessage = "Server Error"

    const promise = fetchCalendar("Japan", "calendar-id", options)

    await expect(promise).rejects.toThrow('[500] Something wrong happened with the message "Server Error"')
    expect(response.destroy).toHaveBeenCalled()
  })

  it("rejects request errors", async () => {
    const promise = fetchCalendar("Japan", "calendar-id", options)

    request.emit("error", new Error("connection failed"))

    await expect(promise).rejects.toThrow("connection failed")
  })

  it("rejects response errors", async () => {
    const promise = fetchCalendar("Japan", "calendar-id", options)

    response.emit("error", new Error("response failed"))

    await expect(promise).rejects.toThrow("response failed")
  })

  it("rejects when the request times out", async () => {
    const promise = fetchCalendar("Japan", "calendar-id", { ...options, timeoutMs: 10 })

    const requestOptions = get.mock.calls[0]?.[1] as { signal?: AbortSignal }
    expect(requestOptions.signal).toBeInstanceOf(AbortSignal)

    const timeoutError = new Error("The operation was aborted")
    timeoutError.name = "AbortError"
    request.emit("error", timeoutError)

    await expect(promise).rejects.toThrow("Request timed out after 10ms")
  })

  it("rejects oversized responses", async () => {
    const promise = fetchCalendar("Japan", "calendar-id", { ...options, maxResponseBytes: 5 })

    response.emit("data", "123456")

    await expect(promise).rejects.toThrow("Response exceeded 5 bytes")
    expect(response.destroy).toHaveBeenCalled()
  })
})
