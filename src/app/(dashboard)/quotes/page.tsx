"use client";

import { useMemo, useState } from "react";
import { Calculator, Plus, Trash2, Info } from "lucide-react";
import {
  calculateQuoteTotals,
  formatBRL,
  type CatalogItemType,
  type QuoteLineInput,
} from "@/lib/oficina/money";
import { SAMPLE_CG160_ITEMS } from "@/lib/oficina/quote-engine";

export default function QuotesPage() {
  const [items, setItems] = useState<QuoteLineInput[]>(SAMPLE_CG160_ITEMS);
  const [headerDiscountReais, setHeaderDiscountReais] = useState("0");
  const [description, setDescription] = useState("");
  const [itemType, setItemType] = useState<CatalogItemType>("moto_part");
  const [quantity, setQuantity] = useState("1");
  const [unitPriceReais, setUnitPriceReais] = useState("");
  const [error, setError] = useState<string | null>(null);

  const headerDiscountCents = useMemo(() => {
    const parsed = Number(headerDiscountReais.replace(",", "."));
    return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : 0;
  }, [headerDiscountReais]);

  const result = useMemo(() => {
    try {
      return {
        totals: calculateQuoteTotals(items, headerDiscountCents),
        err: null as string | null,
      };
    } catch (e) {
      return {
        totals: null,
        err: e instanceof Error ? e.message : "Erro ao calcular orçamento.",
      };
    }
  }, [items, headerDiscountCents]);

  function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = description.trim();
    const qty = Number(quantity.replace(",", "."));
    const unit = Number(unitPriceReais.replace(",", "."));

    if (!trimmed) {
      setError("Informe a descrição da peça ou serviço.");
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("A quantidade deve ser maior que zero.");
      return;
    }
    if (!Number.isFinite(unit) || unit < 0) {
      setError("Informe um preço unitário válido.");
      return;
    }

    setItems((prev) => [
      ...prev,
      {
        id: `item-${Date.now()}`,
        itemType,
        description: trimmed,
        quantity: qty,
        unitPriceCents: Math.round(unit * 100),
      },
    ]);
    setDescription("");
    setQuantity("1");
    setUnitPriceReais("");
  }

  function handleRemoveItem(id: string) {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
            <Calculator className="h-6 w-6 text-primary" />
            Orçamentos — Oficina 360
          </h2>
          <p className="text-sm text-muted-foreground">
            Cálculo exato em centavos separando peças e mão de obra (padrão CDC art. 40).
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
          <Info className="h-3.5 w-3.5" />
          Simulador local · valores fictícios
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <form
            onSubmit={handleAddItem}
            className="rounded-xl border border-border bg-card p-4 space-y-4"
          >
            <h3 className="text-sm font-semibold text-foreground">
              Adicionar item ao orçamento
            </h3>
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <label className="mb-1 block text-xs text-muted-foreground">
                  Descrição
                </label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex.: Troca de óleo 10W30"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs text-muted-foreground">
                  Tipo
                </label>
                <select
                  value={itemType}
                  onChange={(e) => setItemType(e.target.value as CatalogItemType)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                >
                  <option value="moto_part">Motopeça</option>
                  <option value="part">Peça (Auto)</option>
                  <option value="tire">Pneu</option>
                  <option value="fluid">Fluido / Óleo</option>
                  <option value="accessory">Acessório</option>
                  <option value="service">Mão de obra</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs text-muted-foreground">
                  Qtd
                </label>
                <input
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs text-muted-foreground">
                  Unit. (R$)
                </label>
                <input
                  value={unitPriceReais}
                  onChange={(e) => setUnitPriceReais(e.target.value)}
                  placeholder="90,00"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                />
              </div>
            </div>
            {error && <p className="text-xs font-medium text-destructive">{error}</p>}
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" />
              Incluir item
            </button>
          </form>

          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-card-2 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3 text-right">Qtd</th>
                  <th className="px-4 py-3 text-right">Unitário</th>
                  <th className="px-4 py-3 text-right">Subtotal</th>
                  <th className="w-10 px-3 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-muted-foreground"
                    >
                      Nenhum item adicionado.
                    </td>
                  </tr>
                ) : (
                  items.map((item) => {
                    const line = result.totals?.lines.find((l) => l.id === item.id);
                    return (
                      <tr key={item.id} className="hover:bg-muted/40">
                        <td className="px-4 py-3 font-medium text-foreground">
                          {item.description}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {item.itemType === "service" ? "Serviço" : "Peça"}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {item.quantity}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatBRL(item.unitPriceCents)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                          {line ? formatBRL(line.lineTotalCents) : "—"}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            aria-label="Remover item"
                            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <aside className="rounded-xl border border-border bg-card p-5 space-y-4 h-fit">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Resumo do orçamento
          </h3>

          <div>
            <label className="mb-1 block text-xs text-muted-foreground">
              Desconto geral (R$)
            </label>
            <input
              value={headerDiscountReais}
              onChange={(e) => setHeaderDiscountReais(e.target.value)}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
            />
          </div>

          {result.err ? (
            <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              {result.err}
            </p>
          ) : result.totals ? (
            <dl className="space-y-2 border-t border-border pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal peças</dt>
                <dd className="tabular-nums font-medium">
                  {formatBRL(result.totals.subtotalPartsCents)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Mão de obra</dt>
                <dd className="tabular-nums font-medium">
                  {formatBRL(result.totals.subtotalLaborCents)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Descontos</dt>
                <dd className="tabular-nums font-medium text-primary">
                  - {formatBRL(result.totals.totalDiscountCents)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-border pt-3 text-base font-bold">
                <dt>Total</dt>
                <dd className="tabular-nums text-primary">
                  {formatBRL(result.totals.totalCents)}
                </dd>
              </div>
            </dl>
          ) : null}

          <p className="rounded-lg border border-border bg-card-2 p-3 text-xs text-muted-foreground">
            Persistência, geração de PDF imutável (SHA-256) e envio via WhatsApp
            serão habilitados na Fase 2 após aplicar a migration{" "}
            <code className="text-foreground">075_oficina360_core.sql</code> no
            Supabase.
          </p>
        </aside>
      </div>
    </div>
  );
}
