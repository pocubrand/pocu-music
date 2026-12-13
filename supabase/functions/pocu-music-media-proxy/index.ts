import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const UPSTREAM = "https://pocu-audio-proxy.a3m9a41v42.workers.dev";
const MEDIA_PATH = /^audio\/(?:covers\/[a-z0-9][a-z0-9-]{0,80}\.(?:jpe?g|png|webp)|[a-z0-9][a-z0-9-]{0,80}\.(?:m4a|mp3|aac|wav|ogg|mp4))$/i;

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Range, If-Range, If-None-Match, If-Modified-Since",
    "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range, ETag, Last-Modified",
    "X-Content-Type-Options": "nosniff"
  };
}

Deno.serve(async (request: Request) => {
  const cors = corsHeaders();
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { ...cors, Allow: "GET, HEAD, OPTIONS" } });
  }

  const url = new URL(request.url);
  const marker = "/pocu-music-media-proxy/";
  const markerIndex = url.pathname.indexOf(marker);
  const path = markerIndex >= 0
    ? url.pathname.slice(markerIndex + marker.length)
    : url.pathname.replace(/^\/+/, "");

  if (!MEDIA_PATH.test(path) || path.includes("..") || path.includes("%")) {
    return new Response("Not found", { status: 404, headers: cors });
  }

  const upstreamUrl = new URL(path, UPSTREAM + "/");
  upstreamUrl.searchParams.set("v", "2");
  const headers = new Headers();
  for (const name of ["Range", "If-Range", "If-None-Match", "If-Modified-Since"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  let upstream: Response;
  try {
    upstream = await fetch(upstreamUrl, {
      method: request.method,
      headers,
      redirect: "follow",
      signal: AbortSignal.timeout(20000)
    });
  } catch {
    return new Response("Media upstream unavailable", {
      status: 502,
      headers: { ...cors, "Cache-Control": "no-store", "Retry-After": "5" }
    });
  }

  const responseHeaders = new Headers(cors);
  for (const name of ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "ETag", "Last-Modified"]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  responseHeaders.set("Cache-Control", upstream.status === 206
    ? "public, max-age=60, s-maxage=600, stale-while-revalidate=300"
    : "public, max-age=3600, s-maxage=86400, stale-while-revalidate=3600");

  if (upstream.status >= 500) {
    return new Response("Media upstream error", {
      status: 502,
      headers: { ...cors, "Cache-Control": "no-store", "Retry-After": "5" }
    });
  }

  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders
  });
});
