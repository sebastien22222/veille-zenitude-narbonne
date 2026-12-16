import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return Response.json({ error: "Méthode non autorisée." }, { status: 405, headers: corsHeaders });
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return Response.json({ error: "Connexion requise." }, { status: 401, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const githubToken = Deno.env.get("GITHUB_DISPATCH_TOKEN");
  if (!supabaseUrl || !anonKey || !githubToken) {
    return Response.json({ error: "La fonction de collecte n’est pas encore configurée." }, { status: 503, headers: corsHeaders });
  }

  try {
    const token = authorization.slice("Bearer ".length);
    const client = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
    const { data: { user }, error: authError } = await client.auth.getUser(token);
    if (authError || !user) {
      return Response.json({ error: "Session invalide. Reconnectez-vous." }, { status: 401, headers: corsHeaders });
    }

    const { data: membership, error: membershipError } = await client
      .from("workspace_members").select("workspace_id").eq("user_id", user.id).limit(1).maybeSingle();
    if (membershipError || !membership) {
      return Response.json({ error: "Ce compte n’a pas accès à la collecte." }, { status: 403, headers: corsHeaders });
    }

    const githubResponse = await fetch(
      "https://api.github.com/repos/sebastien22222/veille-zenitude-narbonne/actions/workflows/collect.yml/dispatches",
      {
        method: "POST",
        headers: {
          "Accept": "application/vnd.github+json",
          "Authorization": `Bearer ${githubToken}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ref: "main" }),
      },
    );
    if (!githubResponse.ok) {
      const responseBody = await githubResponse.text();
      console.error("GitHub workflow dispatch failed", githubResponse.status, responseBody.slice(0, 500));
      return Response.json({ error: "GitHub n’a pas accepté le lancement. Vérifiez le secret du jeton et le workflow." }, { status: 502, headers: corsHeaders });
    }
    return Response.json({ accepted: true }, { status: 202, headers: corsHeaders });
  } catch (error) {
    console.error("Collection dispatch failed", error);
    return Response.json({ error: "Le lancement de la collecte a échoué." }, { status: 500, headers: corsHeaders });
  }
});
