import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL, SERVICE_ROLE, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const ORIGINS = new Set([
  "https://pocubrand.github.io",
  "http://localhost:3000",
  "http://localhost:5173",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:5173",
]);
function headers(origin: string | null) {
  const out: Record<string,string> = {
    "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods":"POST, OPTIONS",
    "Vary":"Origin","Content-Type":"application/json","Cache-Control":"no-store",
  };
  if (origin && ORIGINS.has(origin)) out["Access-Control-Allow-Origin"] = origin;
  return out;
}
function reply(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {status,headers:headers(origin)});
}
Deno.serve(async req => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null,{status:204,headers:headers(origin)});
  if (req.method !== "POST") return reply({error:"method_not_allowed"},405,origin);
  try {
    const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!bearer) return reply({error:"unauthorized"},401,origin);
    const {data,error} = await admin.auth.getUser(bearer);
    if (error || !data.user) return reply({error:"unauthorized"},401,origin);
    // Trust only app_metadata. user_metadata is user-editable and never grants admin rights.
    if (data.user.app_metadata?.pocu_admin !== true) return reply({error:"forbidden"},403,origin);
    const body = await req.json();
    if (!body || typeof body.action !== "string") return reply({error:"invalid_request"},400,origin);
    if (body.action === "list") {
      const {data:cases,error:rpcError} = await admin.rpc("pocu_admin_list_stream_risk_cases",{
        p_status:typeof body.status === "string" ? body.status : "open",
        p_limit:Number.isInteger(body.limit) ? body.limit : 50,
        p_offset:Number.isInteger(body.offset) ? body.offset : 0
      });
      if (rpcError) {
        console.error("risk case list failed:",rpcError.message);
        return reply({error:"case_list_failed"},400,origin);
      }
      return reply({cases:cases || []},200,origin);
    }
    if (body.action === "review") {
      if (typeof body.case_id !== "string" ||
          !["confirmed","cleared"].includes(body.decision) ||
          typeof body.reason !== "string" || body.reason.trim().length < 5 || body.reason.length > 1000) {
        return reply({error:"invalid_review"},400,origin);
      }
      const {data:review,error:rpcError} = await admin.rpc("pocu_admin_review_stream_risk_case",{
        p_case_id:body.case_id,p_decision:body.decision,
        p_actor:data.user.id,p_reason:body.reason.trim()
      });
      if (rpcError) {
        console.error("risk case review failed:",rpcError.message);
        return reply({error:"case_review_failed"},409,origin);
      }
      return reply({review:review?.[0] || null},200,origin);
    }
    return reply({error:"unsupported_action"},400,origin);
  } catch (error) {
    console.error("stream risk admin failed:",error instanceof Error ? error.message : "unknown");
    return reply({error:"internal_error"},500,origin);
  }
});
