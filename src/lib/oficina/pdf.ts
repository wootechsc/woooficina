import { createHash } from 'node:crypto';
import { formatBRL } from './money';

export interface QuotePdfData {
  workshopName: string;
  quoteNumber: number;
  versionNumber: number;
  customerName: string;
  customerPhone?: string | null;
  vehicleLabel?: string | null;
  items: Array<{
    description: string;
    itemType: string;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
  }>;
  subtotalPartsCents: number;
  subtotalLaborCents: number;
  discountCents: number;
  totalCents: number;
  paymentTerms?: string | null;
  validUntil?: string | null;
  notes?: string | null;
  generatedAtIso: string;
}

export interface GeneratedPdf {
  buffer: Buffer;
  sha256: string;
  filename: string;
}

function escapePdfText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Generates a valid, self-contained PDF 1.4 document with deterministic content
 * and its SHA-256 hash — zero external runtime dependencies required.
 */
export function generateQuotePdf(data: QuotePdfData): GeneratedPdf {
  const lines: string[] = [
    `WOOTECH OFICINA 360 - ORCAMENTO #${data.quoteNumber} (v${data.versionNumber})`,
    `Oficina: ${data.workshopName}`,
    `Data de emissao: ${data.generatedAtIso}`,
    `Cliente: ${data.customerName}${data.customerPhone ? ` | Tel: ${data.customerPhone}` : ''}`,
    `Veiculo: ${data.vehicleLabel || 'Nao informado'}`,
    '----------------------------------------------------------------',
    'ITENS (CDC Art. 40 - Pecas e Mao de Obra discriminados):',
  ];

  for (const item of data.items) {
    const kind = item.itemType === 'service' ? 'SERV' : 'PECA';
    lines.push(
      `[${kind}] ${item.description} | Qtd: ${item.quantity} | Unit: ${formatBRL(item.unitPriceCents)} | Total: ${formatBRL(item.lineTotalCents)}`
    );
  }

  lines.push('----------------------------------------------------------------');
  lines.push(`Subtotal Pecas: ${formatBRL(data.subtotalPartsCents)}`);
  lines.push(`Subtotal Mao de Obra: ${formatBRL(data.subtotalLaborCents)}`);
  lines.push(`Descontos: -${formatBRL(data.discountCents)}`);
  lines.push(`TOTAL GERAL: ${formatBRL(data.totalCents)}`);

  if (data.paymentTerms) {
    lines.push(`Condicoes de pagamento: ${data.paymentTerms}`);
  }
  if (data.validUntil) {
    lines.push(`Validade do orcamento: ${data.validUntil}`);
  }
  if (data.notes) {
    lines.push(`Observacoes: ${data.notes}`);
  }

  const streamOps: string[] = ['BT', '/F1 10 Tf', '40 780 Td', '14 TL'];
  lines.forEach((line, idx) => {
    const escaped = escapePdfText(line);
    if (idx === 0) {
      streamOps.push(`(${escaped}) Tj`);
    } else {
      streamOps.push(`T* (${escaped}) Tj`);
    }
  });
  streamOps.push('ET');
  const streamContent = streamOps.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const buffer = Buffer.from(pdf, 'utf8');
  const sha256 = createHash('sha256').update(buffer).digest('hex');

  return {
    buffer,
    sha256,
    filename: `orcamento-${data.quoteNumber}-v${data.versionNumber}.pdf`,
  };
}
