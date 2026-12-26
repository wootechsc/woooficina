import { requireApiKey } from '@/lib/auth/api-context';
import { ok, fail, toApiErrorResponse } from '@/lib/api/v1/respond';
import { isUuid } from '@/lib/api/v1/pagination';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireApiKey(request, 'contacts:read');
    const { id } = await context.params;
    if (!isUuid(id)) {
      return fail('bad_request', 'Invalid vehicle id', 400);
    }

    const [vehicleRes, ownershipRes, quotesRes, workOrdersRes] = await Promise.all([
      ctx.supabase
        .from('vehicles')
        .select('*')
        .eq('account_id', ctx.accountId)
        .eq('id', id)
        .maybeSingle(),
      ctx.supabase
        .from('vehicle_ownerships')
        .select('*')
        .eq('account_id', ctx.accountId)
        .eq('vehicle_id', id)
        .order('started_at', { ascending: false }),
      ctx.supabase
        .from('quotes')
        .select('id, quote_number, status, current_version_number, created_at')
        .eq('account_id', ctx.accountId)
        .eq('vehicle_id', id)
        .order('created_at', { ascending: false }),
      ctx.supabase
        .from('work_orders')
        .select('id, order_number, status, total_cents, created_at, closed_at')
        .eq('account_id', ctx.accountId)
        .eq('vehicle_id', id)
        .order('created_at', { ascending: false }),
    ]);

    if (!vehicleRes.data) {
      return fail('not_found', 'Vehicle not found', 404);
    }

    return ok({
      vehicle: vehicleRes.data,
      ownerships: ownershipRes.data ?? [],
      quotes: quotesRes.data ?? [],
      work_orders: workOrdersRes.data ?? [],
    });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
