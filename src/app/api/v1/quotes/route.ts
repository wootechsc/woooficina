import { requireApiKey } from '@/lib/auth/api-context';
import { ok, fail, toApiErrorResponse } from '@/lib/api/v1/respond';
import { calculateQuoteTotals, type QuoteLineInput } from '@/lib/oficina/money';

export async function GET(request: Request) {
  try {
    const ctx = await requireApiKey(request, 'contacts:read');
    const url = new URL(request.url);
    const contactId = url.searchParams.get('contact_id');
    const status = url.searchParams.get('status');

    let query = ctx.supabase
      .from('quotes')
      .select('*, versions:quote_versions(*)')
      .eq('account_id', ctx.accountId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (contactId) query = query.eq('contact_id', contactId);
    if (status) query = query.eq('status', status);

    const { data, error } = await query;
    if (error) {
      return fail('internal', 'Failed to list quotes', 500);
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

    const contactId = typeof body.contact_id === 'string' ? body.contact_id : '';
    if (!contactId) {
      return fail('bad_request', "'contact_id' is required", 400);
    }

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const headerDiscountCents =
      typeof body.discount_cents === 'number' ? Math.round(body.discount_cents) : 0;

    const lineInputs: QuoteLineInput[] = rawItems.map((item, idx) => {
      const row = item as Record<string, unknown>;
      return {
        id: String(idx),
        itemType: (row.item_type as QuoteLineInput['itemType']) ?? 'part',
        description: String(row.description ?? 'Item'),
        quantity: Number(row.quantity ?? 1),
        unitPriceCents: Number(row.unit_price_cents ?? 0),
        discountCents: Number(row.discount_cents ?? 0),
      };
    });

    const totals = calculateQuoteTotals(lineInputs, headerDiscountCents);

    const { data: lastQuote } = await ctx.supabase
      .from('quotes')
      .select('quote_number')
      .eq('account_id', ctx.accountId)
      .order('quote_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextNumber = (lastQuote?.quote_number ?? 0) + 1;

    const { data: quote, error: quoteErr } = await ctx.supabase
      .from('quotes')
      .insert({
        account_id: ctx.accountId,
        contact_id: contactId,
        vehicle_id: typeof body.vehicle_id === 'string' ? body.vehicle_id : null,
        conversation_id:
          typeof body.conversation_id === 'string' ? body.conversation_id : null,
        quote_number: nextNumber,
        status: 'draft',
        current_version_number: 1,
      })
      .select('*')
      .single();

    if (quoteErr || !quote) {
      return fail('bad_request', quoteErr?.message ?? 'Failed to create quote', 400);
    }

    const { data: version, error: versionErr } = await ctx.supabase
      .from('quote_versions')
      .insert({
        account_id: ctx.accountId,
        quote_id: quote.id,
        version_number: 1,
        subtotal_parts_cents: totals.subtotalPartsCents,
        subtotal_labor_cents: totals.subtotalLaborCents,
        discount_cents: totals.totalDiscountCents,
        total_cents: totals.totalCents,
        payment_terms:
          typeof body.payment_terms === 'string' ? body.payment_terms : null,
        notes: typeof body.notes === 'string' ? body.notes : null,
      })
      .select('*')
      .single();

    if (versionErr || !version) {
      return fail('internal', versionErr?.message ?? 'Failed to create quote version', 500);
    }

    if (totals.lines.length > 0) {
      await ctx.supabase.from('quote_items').insert(
        totals.lines.map((line, sortOrder) => ({
          account_id: ctx.accountId,
          quote_version_id: version.id,
          item_type: line.itemType,
          description: line.description,
          quantity: line.quantity,
          unit_price_cents: line.unitPriceCents,
          discount_cents: line.discountCents,
          line_total_cents: line.lineTotalCents,
          sort_order: sortOrder,
        }))
      );
    }

    return ok({ quote, version, totals }, 201);
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
