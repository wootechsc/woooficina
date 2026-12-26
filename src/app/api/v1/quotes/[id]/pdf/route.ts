import { requireApiKey } from '@/lib/auth/api-context';
import { fail, toApiErrorResponse } from '@/lib/api/v1/respond';
import { isUuid } from '@/lib/api/v1/pagination';
import { generateQuotePdf } from '@/lib/oficina/pdf';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireApiKey(request, 'contacts:read');
    const { id } = await context.params;
    if (!isUuid(id)) {
      return fail('bad_request', 'Invalid quote id', 400);
    }

    const { data: quote } = await ctx.supabase
      .from('quotes')
      .select('*, contact:contacts(name, phone), vehicle:vehicles(brand, model, plate)')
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

    const contact = quote.contact as { name?: string; phone?: string } | null;
    const vehicle = quote.vehicle as { brand?: string; model?: string; plate?: string } | null;
    const rawItems = (version.items ?? []) as Array<{
      description: string;
      item_type: string;
      quantity: number;
      unit_price_cents: number;
      line_total_cents: number;
    }>;

    const generated = generateQuotePdf({
      workshopName: 'WooTech Oficina 360',
      quoteNumber: Number(quote.quote_number),
      versionNumber: Number(version.version_number),
      customerName: contact?.name ?? 'Cliente',
      customerPhone: contact?.phone ?? null,
      vehicleLabel: vehicle ? `${vehicle.brand} ${vehicle.model} (${vehicle.plate})` : null,
      items: rawItems.map((i) => ({
        description: i.description,
        itemType: i.item_type,
        quantity: Number(i.quantity),
        unitPriceCents: Number(i.unit_price_cents),
        lineTotalCents: Number(i.line_total_cents),
      })),
      subtotalPartsCents: Number(version.subtotal_parts_cents),
      subtotalLaborCents: Number(version.subtotal_labor_cents),
      discountCents: Number(version.discount_cents),
      totalCents: Number(version.total_cents),
      paymentTerms: version.payment_terms,
      validUntil: quote.valid_until,
      notes: version.notes,
      generatedAtIso: new Date().toISOString(),
    });

    await ctx.supabase
      .from('quote_versions')
      .update({ pdf_sha256: generated.sha256 })
      .eq('account_id', ctx.accountId)
      .eq('id', version.id);

    return new Response(new Uint8Array(generated.buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${generated.filename}"`,
        'X-PDF-SHA256': generated.sha256,
      },
    });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
