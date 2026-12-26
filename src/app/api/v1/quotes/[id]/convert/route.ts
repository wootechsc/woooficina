import { requireApiKey } from '@/lib/auth/api-context';
import { ok, fail, toApiErrorResponse } from '@/lib/api/v1/respond';
import { isUuid } from '@/lib/api/v1/pagination';
import {
  buildWorkOrderFromApproval,
  type QuoteStatus,
} from '@/lib/oficina/quote-engine';
import type { QuoteLineInput } from '@/lib/oficina/money';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireApiKey(request, 'contacts:write');
    const { id } = await context.params;
    if (!isUuid(id)) {
      return fail('bad_request', 'Invalid quote id', 400);
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const approvedItemIds = Array.isArray(body?.approved_item_ids)
      ? body.approved_item_ids.map(String)
      : [];

    const { data: quote } = await ctx.supabase
      .from('quotes')
      .select('*')
      .eq('account_id', ctx.accountId)
      .eq('id', id)
      .maybeSingle();

    if (!quote) {
      return fail('not_found', 'Quote not found', 404);
    }

    const { data: version } = await ctx.supabase
      .from('quote_versions')
      .select('*, items:quote_items(*)')
      .eq('account_id', ctx.accountId)
      .eq('quote_id', quote.id)
      .eq('version_number', quote.current_version_number)
      .maybeSingle();

    if (!version) {
      return fail('not_found', 'Quote version not found', 404);
    }

    const idempotencyKey = `quote:${quote.id}:v${version.version_number}:wo`;
    const { data: existingWo } = await ctx.supabase
      .from('work_orders')
      .select('*')
      .eq('account_id', ctx.accountId)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existingWo) {
      return ok({ work_order: existingWo, idempotent_replay: true }, 200);
    }

    const rawItems = (version.items ?? []) as Array<{
      id: string;
      item_type: QuoteLineInput['itemType'];
      description: string;
      quantity: number;
      unit_price_cents: number;
      discount_cents: number;
      catalog_item_id: string | null;
    }>;

    const draft = buildWorkOrderFromApproval(
      {
        accountId: ctx.accountId,
        quoteId: quote.id,
        versionNumber: Number(version.version_number),
        status: (quote.status === 'draft' ? 'approved' : quote.status) as QuoteStatus,
        isLocked: Boolean(version.is_locked),
        items: rawItems.map((i) => ({
          id: i.id,
          itemType: i.item_type,
          description: i.description,
          quantity: Number(i.quantity),
          unitPriceCents: Number(i.unit_price_cents),
          discountCents: Number(i.discount_cents),
        })),
        headerDiscountCents: Number(version.discount_cents),
      },
      approvedItemIds.length > 0 ? approvedItemIds : rawItems.map((i) => i.id)
    );

    const { data: lastWo } = await ctx.supabase
      .from('work_orders')
      .select('order_number')
      .eq('account_id', ctx.accountId)
      .order('order_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextOrderNumber = (lastWo?.order_number ?? 0) + 1;

    const { data: workOrder, error: woErr } = await ctx.supabase
      .from('work_orders')
      .insert({
        account_id: ctx.accountId,
        contact_id: quote.contact_id,
        vehicle_id: quote.vehicle_id,
        source_quote_version_id: version.id,
        idempotency_key: draft.idempotencyKey,
        order_number: nextOrderNumber,
        status: 'open',
        total_parts_cents: draft.totals.subtotalPartsCents,
        total_labor_cents: draft.totals.subtotalLaborCents,
        discount_cents: draft.totals.totalDiscountCents,
        total_cents: draft.totals.totalCents,
      })
      .select('*')
      .single();

    if (woErr || !workOrder) {
      return fail('bad_request', woErr?.message ?? 'Failed to convert quote', 400);
    }

    await ctx.supabase.from('work_order_items').insert(
      draft.totals.lines.map((line) => ({
        account_id: ctx.accountId,
        work_order_id: workOrder.id,
        source_quote_item_id: line.id,
        item_type: line.itemType,
        description: line.description,
        quantity: line.quantity,
        unit_price_cents: line.unitPriceCents,
        discount_cents: line.discountCents,
        line_total_cents: line.lineTotalCents,
      }))
    );

    await Promise.all([
      ctx.supabase
        .from('quotes')
        .update({ status: 'converted' })
        .eq('account_id', ctx.accountId)
        .eq('id', quote.id),
      ctx.supabase
        .from('quote_versions')
        .update({ is_locked: true })
        .eq('account_id', ctx.accountId)
        .eq('id', version.id),
    ]);

    return ok({ work_order: workOrder, idempotent_replay: false }, 201);
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
