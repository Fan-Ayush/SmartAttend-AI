import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ownerEmail = 'smartattendai1006@gmail.com';
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const authorization = request.headers.get('Authorization');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!authorization || !supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ error: 'Authentication or server configuration is missing.' }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user || userData.user.email?.toLowerCase() !== ownerEmail) {
    return jsonResponse({ error: 'Only the account owner can review requests.' }, 403);
  }

  let requestId: string;
  let decision: string;
  try {
    const body = await request.json();
    requestId = body.requestId;
    decision = body.decision;
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  if (typeof requestId !== 'string' || !/^[0-9a-f-]{36}$/i.test(requestId)) {
    return jsonResponse({ error: 'A valid request ID is required.' }, 400);
  }
  if (decision !== 'approved' && decision !== 'rejected') {
    return jsonResponse({ error: 'Decision must be approved or rejected.' }, 400);
  }

  const service = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: reviewError } = await service.rpc('review_account_request', {
    p_request_id: requestId,
    p_decision: decision,
    p_reviewer_id: userData.user.id,
  });

  if (reviewError) return jsonResponse({ error: reviewError.message }, 400);
  return jsonResponse({ reviewed: true, decision });
});
