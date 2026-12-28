/**
 * The website's way around a cloud provider that will not answer a browser
 * directly (no CORS headers for the 2%Ai web origin) — the desktop app
 * sidesteps this with its own Rust proxy, but a browser tab has no such
 * escape hatch of its own. Instead, a signed-in device asks the Pi it is
 * already allowed to talk to (same origin rules as chat/project sync) to
 * make the real call and hand back the answer untouched.
 *
 * Used only for a genuinely public cloud host outside the pinned direct-
 * fetch allow-list (see `isDirectFetchAllowed` in `backend.ts`) — never for a
 * LAN backend, which the Pi cannot reach anyway (its own SSRF guard refuses
 * any private address, same as this one is meant to).
 */
import { useSyncStore } from "../stores/syncStore";

/** Whether this device can ask the Pi to relay a call right now — only once
 *  signed in to sync, since the relay checks the same session token. */
export function webRelayAvailable(): boolean {
  const s = useSyncStore.getState();
  return s.enabled && !!s.token && !!s.serverUrl;
}

/** Ask the signed-in Pi to make `url` on our behalf and stream its answer
 *  back byte for byte — status, content-type and all, so callers that read
 *  `res.status` or `res.body` work exactly as they would against a direct
 *  fetch that succeeded. */
export async function webRelayFetch(
  url: string,
  options?: { method?: string; body?: string; headers?: Record<string, string>; signal?: AbortSignal }
): Promise<Response> {
  const { serverUrl, token } = useSyncStore.getState();
  return fetch(`${serverUrl}/v1/relay`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      url,
      method: options?.method || "GET",
      headers: options?.headers ?? {},
      body: options?.body ?? null,
    }),
    signal: options?.signal,
  });
}
