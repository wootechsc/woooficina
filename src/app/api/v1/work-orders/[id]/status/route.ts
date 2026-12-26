import { requireApiKey } from '@/lib/auth/api-context';
import { ok, fail, toApiErrorResponse } from '@/lib/api/v1/respond';
import { isUuid } from '@/lib/api/v1/pagination';

const VALID_WO_STATUSES = [
  'open',
  'awaiting_parts',
  'in_progress',
  'inspection',
  'ready',
  'delivered',
  'cancelled',
] as const;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireApiKey(request, 'contacts:write');
    const { id } = await context.params;
    if (!isUuid(id)) {
      return fail('bad_request', 'Invalid work order id', 400);
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const status = typeof body?.status === 'string' ? body.status : '';
    if (!(VALID_WO_STATUSES as readonly string[]).includes(status)) {
      return fail('bad_request', `Invalid status '${status}'`, 400);
    }

    const updates: Record<string, unknown> = { status };
    if (status === 'delivered') {
      updates.closed_at = new Date().toISOString();
    }

    const { data, error } = await ctx.supabase
      .from('work_orders')
      .update(updates)
      .eq('account_id', ctx.accountId)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) {
      return fail('not_found', 'Work order not found', 404);
    }

    return ok(data);
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
