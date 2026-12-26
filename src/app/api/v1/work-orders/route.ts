import { requireApiKey } from '@/lib/auth/api-context';
import { ok, fail, toApiErrorResponse } from '@/lib/api/v1/respond';

export async function GET(request: Request) {
  try {
    const ctx = await requireApiKey(request, 'contacts:read');
    const url = new URL(request.url);
    const contactId = url.searchParams.get('contact_id');
    const status = url.searchParams.get('status');

    let query = ctx.supabase
      .from('work_orders')
      .select('*, vehicle:vehicles(brand, model, plate), items:work_order_items(*)')
      .eq('account_id', ctx.accountId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (contactId) query = query.eq('contact_id', contactId);
    if (status) query = query.eq('status', status);

    const { data, error } = await query;
    if (error) {
      return fail('internal', 'Failed to list work orders', 500);
    }
    return ok(data ?? []);
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
