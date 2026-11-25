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

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const resendApiKey = Deno.env.get('RESEND_API_KEY');
  const fromEmail = Deno.env.get('RESEND_FROM_EMAIL');

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Supabase function secrets are not configured.' }, 500);
  }
  if (!resendApiKey || !fromEmail) {
    return jsonResponse({ error: 'Owner email notifications are not configured.' }, 503);
  }

  let userId: string;
  try {
    const body = await request.json();
    userId = body.userId;
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  if (typeof userId !== 'string' || !/^[0-9a-f-]{36}$/i.test(userId)) {
    return jsonResponse({ error: 'A valid account ID is required.' }, 400);
  }

  const service = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: accountRequest, error: requestError } = await service
    .from('account_requests')
    .select('id, email, requested_role, full_name, branch, phone, owner_notified_at')
    .eq('user_id', userId)
    .eq('status', 'pending')
    .maybeSingle();

  if (requestError) return jsonResponse({ error: 'Could not load the pending request.' }, 500);
  if (!accountRequest) return jsonResponse({ error: 'No pending account request was found.' }, 404);
  if (accountRequest.owner_notified_at) return jsonResponse({ sent: true, alreadySent: true });

  const notificationTime = new Date().toISOString();
  const { data: claim, error: claimError } = await service
    .from('account_requests')
    .update({ owner_notified_at: notificationTime })
    .eq('id', accountRequest.id)
    .eq('status', 'pending')
    .is('owner_notified_at', null)
    .select('id')
    .maybeSingle();

  if (claimError) return jsonResponse({ error: 'Could not queue the owner notification.' }, 500);
  if (!claim) return jsonResponse({ sent: true, alreadySent: true });

  const details = [
    `Account type: ${accountRequest.requested_role}`,
    `Applicant: ${accountRequest.full_name || 'Not provided'}`,
    `Email: ${accountRequest.email}`,
    accountRequest.branch ? `Branch: ${accountRequest.branch}` : null,
    accountRequest.phone ? `Phone: ${accountRequest.phone}` : null,
    '',
    'Sign in to SmartAttend AI as the owner and open Account approvals to review this request.',
  ].filter(Boolean).join('\n');

  const emailResponse = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [ownerEmail],
      reply_to: accountRequest.email,
      subject: `SmartAttend AI ${accountRequest.requested_role} account request`,
      text: details,
    }),
  });

  if (!emailResponse.ok) {
    await service
      .from('account_requests')
      .update({ owner_notified_at: null })
      .eq('id', accountRequest.id)
      .eq('owner_notified_at', notificationTime);
    return jsonResponse({ error: 'Resend could not deliver the owner notification.' }, 502);
  }

  return jsonResponse({ sent: true });
});
