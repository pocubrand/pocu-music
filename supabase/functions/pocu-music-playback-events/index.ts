import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_ORIGINS = new Set([
  "https://pocubrand.github.io",
  "http://localhost:3000",
  "http://localhost:5173",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:5173",
]);

function corsHeaders(origin: string | null) {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(body: unknown, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

class PayloadTooLargeError extends Error {}

async function readJsonLimited(req: Request): Promise<unknown> {
  if (!req.body) throw new Error("empty_body");
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let source = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 4096) {
      await reader.cancel();
      throw new PayloadTooLargeError("payload_too_large");
    }
    source += decoder.decode(value, { stream: true });
  }
  source += decoder.decode();
  return JSON.parse(source);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);

  try {
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (contentLength > 4096) return json({ error: "payload_too_large" }, 413, origin);
    if (!req.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      return json({ error: "unsupported_media_type" }, 415, origin);
    }

    const authorization = req.headers.get("Authorization") ?? "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) return json({ error: "unauthorized" }, 401, origin);

    // Verify the actual Supabase user. Never trust a user_id supplied by the browser.
    const { data: authData, error: authError } = await admin.auth.getUser(match[1]);
    if (authError || !authData.user) return json({ error: "unauthorized" }, 401, origin);
    const userId = authData.user.id;

    let body: any;
    try {
      body = await readJsonLimited(req);
    } catch (error) {
      if (error instanceof PayloadTooLargeError) {
        return json({ error: "payload_too_large" }, 413, origin);
      }
      return json({ error: "invalid_json" }, 400, origin);
    }
    if (!body || typeof body !== "object" || typeof body.action !== "string") {
      return json({ error: "invalid_request" }, 400, origin);
    }

    if (body.action === "start") {
      const position = body.position_seconds ?? 0;
      if (
        typeof body.session_id !== "string" || !UUID.test(body.session_id) ||
        typeof body.track_id !== "string" || body.track_id.length < 1 || body.track_id.length > 160 ||
        !Number.isInteger(body.duration_seconds) || body.duration_seconds < 1 || body.duration_seconds > 14400 ||
        !isFiniteNumber(position) || position < 0 || position > body.duration_seconds
      ) return json({ error: "invalid_playback_session" }, 400, origin);

      const { data, error } = await admin.rpc("pocu_start_playback_session", {
        p_session_id: body.session_id,
        p_user_id: userId,
        p_track_id: body.track_id,
        p_duration_seconds: body.duration_seconds,
        p_position_seconds: position,
      });
      if (error) {
        console.error("playback start failed:", error.message);
        return json({ error: "playback_session_start_failed" }, 400, origin);
      }
      return json({ session_id: data, status: "playing" }, 200, origin);
    }

    const sessionId = body.session_id;
    const position = body.position_seconds;
    const allowedActions = new Set(["heartbeat", "pause", "resume", "finish"]);
    const allowedReasons = new Set(["ended", "skip", "crossfade", "replaced", "error", "page_exit"]);
    if (
      typeof sessionId !== "string" || !UUID.test(sessionId) ||
      !allowedActions.has(body.action) ||
      !isFiniteNumber(position) || position < 0 ||
      (body.reason != null && !allowedReasons.has(body.reason))
    ) return json({ error: "invalid_playback_event" }, 400, origin);

    const { data, error } = await admin.rpc("pocu_update_playback_session", {
      p_session_id: sessionId,
      p_user_id: userId,
      p_action: body.action,
      p_position_seconds: position,
      p_reason: body.reason ?? null,
    });
    if (error) {
      console.error("playback event rejected:", error.message);
      return json({ error: "playback_event_rejected" }, 400, origin);
    }
    return json({ result: data }, 200, origin);
  } catch (error) {
    console.error("playback event handler failed:", error instanceof Error ? error.message : "unknown");
    return json({ error: "internal_error" }, 500, origin);
  }
});
