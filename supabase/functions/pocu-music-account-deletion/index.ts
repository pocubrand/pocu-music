import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const POCU_ID_ISSUER = "https://pocubrand.github.io/pocu-id/";
const POCU_ID_JWKS = "https://tpkirrvhojtukzldalvj.supabase.co/functions/v1/pocu-id-oidc/jwks";
const AUDIENCE = "pocu-music-account-deletion";
const admin = createClient(SUPABASE_URL, SERVICE_ROLE, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function subjectHash(subject: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(subject)));
  return [...digest].map(value => value.toString(16).padStart(2, "0")).join("");
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
const decode = (part: string) => {
  const value = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = value + "=".repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
};
function parsePart(part: string) {
  return JSON.parse(new TextDecoder().decode(decode(part)));
}

async function verifyAssertion(token: string) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("invalid_assertion");
  const header = parsePart(parts[0]);
  const claims = parsePart(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new Error("invalid_assertion");
  const now = Math.floor(Date.now() / 1000);
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (
    claims.iss !== POCU_ID_ISSUER ||
    !audiences.includes(AUDIENCE) ||
    typeof claims.sub !== "string" || !UUID.test(claims.sub) ||
    typeof claims.iat !== "number" || Math.abs(now - claims.iat) > 300 ||
    typeof claims.exp !== "number" || claims.exp <= now || claims.exp > now + 360 ||
    typeof claims.jti !== "string" || !UUID.test(claims.jti) ||
    claims.request_id !== claims.jti ||
    claims.pocu_action !== "account_deletion"
  ) throw new Error("invalid_assertion");

  const response = await fetch(POCU_ID_JWKS, { headers: { "Accept": "application/json" } });
  if (!response.ok) throw new Error("pocu_id_jwks_unavailable");
  const jwks = await response.json();
  const jwk = Array.isArray(jwks.keys) ? jwks.keys.find((key: JsonWebKey & { kid?: string }) => key.kid === header.kid) : null;
  if (!jwk) throw new Error("unknown_signing_key");
  const key = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5", key, decode(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]),
  );
  if (!valid) throw new Error("invalid_signature");
  return { pocuIdUserId: claims.sub as string, requestId: claims.jti as string };
}

async function listFolderPaths(bucket: string, prefix: string, depth = 0): Promise<string[]> {
  if (depth > 8) throw new Error("storage_folder_depth_exceeded");
  const paths: string[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, {
      limit: 1000, offset, sortBy: { column: "name", order: "asc" },
    });
    if (error) throw error;
    const entries = data ?? [];
    for (const entry of entries) {
      const path = prefix ? prefix + "/" + entry.name : entry.name;
      if (entry.id === null) paths.push(...await listFolderPaths(bucket, path, depth + 1));
      else paths.push(path);
    }
    if (entries.length < 1000) break;
    offset += entries.length;
  }
  return paths;
}

async function removeUserStorage(userId: string) {
  const { data: ownedObjects, error: ownedError } = await admin.rpc(
    "pocu_music_owned_storage_objects", { p_user_id: userId },
  );
  if (ownedError) throw ownedError;
  const objects: { bucket_id: string; name: string }[] = (ownedObjects ?? []).map(
    (item: { bucket_id: string; object_name: string }) => ({
      bucket_id: item.bucket_id,
      name: item.object_name,
    }),
  );

  const buckets = ["avatars", "playlist-covers"];
  const pathsByBucket = new Map<string, Set<string>>();
  for (const row of objects) {
    if (!row.bucket_id || !row.name) continue;
    if (!pathsByBucket.has(row.bucket_id)) pathsByBucket.set(row.bucket_id, new Set());
    pathsByBucket.get(row.bucket_id)!.add(row.name);
  }
  for (const bucket of buckets) {
    const folderPaths = await listFolderPaths(bucket, userId);
    if (!pathsByBucket.has(bucket)) pathsByBucket.set(bucket, new Set());
    for (const path of folderPaths) pathsByBucket.get(bucket)!.add(path);
  }

  let removed = 0;
  for (const [bucket, pathSet] of pathsByBucket) {
    const paths = [...pathSet];
    for (let index = 0; index < paths.length; index += 100) {
      const batch = paths.slice(index, index + 100);
      if (!batch.length) continue;
      const { error } = await admin.storage.from(bucket).remove(batch);
      if (error) throw error;
      removed += batch.length;
    }
  }
  return removed;
}

async function deleteMusicAccount(pocuIdUserId: string, requestId: string) {
  const subjectDigest = await subjectHash(pocuIdUserId);
  const { data: previous, error: previousError } = await admin
    .from("pocu_music_account_deletion_receipts")
    .select("pocu_id_subject_hash,request_id,music_user_id,status,result")
    .eq("pocu_id_subject_hash", subjectDigest).maybeSingle();
  if (previousError) throw previousError;
  if (previous?.status === "completed" && previous.result?.linked === true) {
    return { deleted: true, alreadyCompleted: true, ...(previous.result ?? {}) };
  }
  if (previous && previous.request_id !== requestId &&
      (previous.result?.linked === true || previous.music_user_id)) {
    throw new Error("deletion_request_conflict");
  }

  let musicUserId = previous?.music_user_id ?? null;
  if (!musicUserId) {
    const { data: identityRows, error } = await admin.rpc(
      "pocu_music_lookup_pocu_id_identity", { p_pocu_id_user_id: pocuIdUserId },
    );
    if (error) throw error;
    const matches = identityRows ?? [];
    if (matches.length > 1) throw new Error("multiple_music_identities_found");
    musicUserId = matches[0]?.music_user_id ?? null;
    if (!musicUserId) {
      const receiptWrite = previous
        ? await admin.from("pocu_music_account_deletion_receipts").update({
            request_id: requestId,
            music_user_id: null,
            status: "completed",
            failure_code: "pocu_music_identity_not_found",
            result: { linked: false, musicAccountDeleted: false, deletedTables: [], removedStorageObjects: 0 },
            completed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }).eq("pocu_id_subject_hash", subjectDigest)
        : await admin.from("pocu_music_account_deletion_receipts").insert({
            pocu_id_subject_hash: subjectDigest,
            request_id: requestId,
            music_user_id: null,
            status: "completed",
            failure_code: "pocu_music_identity_not_found",
            result: { linked: false, musicAccountDeleted: false, deletedTables: [], removedStorageObjects: 0 },
            completed_at: new Date().toISOString(),
          });
      if (receiptWrite.error) throw receiptWrite.error;
      return { deleted: true, linked: false, musicAccountDeleted: false };
    }
    const receiptWrite = previous
      ? await admin.from("pocu_music_account_deletion_receipts").update({
          request_id: requestId,
          music_user_id: musicUserId,
          status: "processing",
          failure_code: null,
          result: {},
          completed_at: null,
          updated_at: new Date().toISOString(),
        }).eq("pocu_id_subject_hash", subjectDigest)
      : await admin.from("pocu_music_account_deletion_receipts").insert({
          pocu_id_subject_hash: subjectDigest,
          request_id: requestId,
          music_user_id: musicUserId,
          status: "processing",
          result: {},
        });
    if (receiptWrite.error) {
      const { data: raced, error: racedError } = await admin.from("pocu_music_account_deletion_receipts")
        .select("request_id,music_user_id,status,result")
        .eq("pocu_id_subject_hash", subjectDigest).maybeSingle();
      if (racedError) throw racedError;
      if (!raced || raced.request_id !== requestId) throw receiptWrite.error;
      if (raced.status === "completed" && raced.result?.linked === true) {
        return { deleted: true, alreadyCompleted: true, ...(raced.result ?? {}) };
      }
      musicUserId = raced.music_user_id;
    }
  }
  if (!musicUserId) {
    return { deleted: true, linked: false, musicAccountDeleted: false };
  }

  const deletedTables: string[] = [];
  const removedStorageObjects = await removeUserStorage(musicUserId);
  const userTables = [
    "dislikes", "favorite_albums", "favorite_artists", "favorite_playlists",
    "favorites", "play_history", "recent", "reports", "skip_stats", "track_plays",
  ];
  for (const table of userTables) {
    const { error } = await admin.from(table).delete().eq("user_id", musicUserId);
    if (error) throw error;
    deletedTables.push(table);
  }
  {
    const { error } = await admin.from("playlists").delete().eq("user_id", musicUserId);
    if (error) throw error;
    deletedTables.push("playlists");
  }
  {
    const { error } = await admin.from("profiles").delete().eq("id", musicUserId);
    if (error) throw error;
    deletedTables.push("profiles");
  }

  const { error: userError } = await admin.auth.admin.deleteUser(musicUserId, false);
  if (userError && userError.status !== 404) throw userError;

  const result = {
    linked: true,
    musicAccountDeleted: true,
    deletedTables,
    removedStorageObjects,
  };
  const { error: receiptError } = await admin.from("pocu_music_account_deletion_receipts")
    .update({
      status: "completed",
      failure_code: null,
      music_user_id: null,
      result,
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("pocu_id_subject_hash", subjectDigest).eq("request_id", requestId);
  if (receiptError) throw receiptError;
  return { deleted: true, ...result };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const length = Number(req.headers.get("content-length") ?? "0");
    if (length > 8192) return json({ error: "payload_too_large" }, 413);
    const body = await req.json();
    if (typeof body.assertion !== "string" || body.assertion.length > 4096) {
      return json({ error: "invalid_assertion" }, 400);
    }
    const { pocuIdUserId, requestId } = await verifyAssertion(body.assertion);
    const result = await deleteMusicAccount(pocuIdUserId, requestId);
    return json({ result });
  } catch (error) {
    const code = error instanceof Error ? error.message : "unknown";
    console.error("Pocu Music account deletion failed:", code);
    if (["invalid_assertion", "invalid_signature", "unknown_signing_key"].includes(code)) {
      return json({ error: "unauthorized", code }, 401);
    }
    if (code === "pocu_id_jwks_unavailable") {
      return json({ error: "identity_provider_unavailable", code }, 503);
    }
    return json({ error: "account_deletion_failed", code }, 500);
  }
});
