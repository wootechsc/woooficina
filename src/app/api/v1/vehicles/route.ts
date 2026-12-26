import { requireApiKey } from '@/lib/auth/api-context';
import { ok, fail, toApiErrorResponse } from '@/lib/api/v1/respond';

export async function GET(request: Request) {
  try {
    const ctx = await requireApiKey(request, 'contacts:read');
    const url = new URL(request.url);
    const contactId = url.searchParams.get('contact_id');
    const vehicleType = url.searchParams.get('vehicle_type');

    let query = ctx.supabase
      .from('vehicles')
      .select('*')
      .eq('account_id', ctx.accountId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (contactId) query = query.eq('current_contact_id', contactId);
    if (vehicleType) query = query.eq('vehicle_type', vehicleType);

    const { data, error } = await query;
    if (error) {
      return fail('internal', 'Failed to list vehicles', 500);
    }
    return ok(data ?? []);
  } catch (err) {
    return toApiErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireApiKey(request, 'contacts:write');
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return fail('bad_request', 'Request body must be a JSON object', 400);
    }

    const plate = typeof body.plate === 'string' ? body.plate.trim().toUpperCase() : '';
    const brand = typeof body.brand === 'string' ? body.brand.trim() : '';
    const model = typeof body.model === 'string' ? body.model.trim() : '';
    const vehicleType =
      typeof body.vehicle_type === 'string' ? body.vehicle_type : 'car';

    if (!plate || !brand || !model) {
      return fail('bad_request', "'plate', 'brand', and 'model' are required", 400);
    }

    const { data, error } = await ctx.supabase
      .from('vehicles')
      .insert({
        account_id: ctx.accountId,
        current_contact_id:
          typeof body.current_contact_id === 'string' ? body.current_contact_id : null,
        vehicle_type: vehicleType,
        plate,
        vin: typeof body.vin === 'string' ? body.vin.trim() : null,
        brand,
        model,
        version: typeof body.version === 'string' ? body.version.trim() : null,
        model_year: typeof body.model_year === 'number' ? body.model_year : null,
        displacement_cc:
          typeof body.displacement_cc === 'number' ? body.displacement_cc : null,
        odometer_km: typeof body.odometer_km === 'number' ? body.odometer_km : 0,
        specs: typeof body.specs === 'object' && body.specs !== null ? body.specs : {},
      })
      .select('*')
      .single();

    if (error) {
      return fail('bad_request', error.message, 400);
    }

    return ok(data, 201);
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
