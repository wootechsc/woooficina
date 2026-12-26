"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { CarFront, ClipboardList, FileSpreadsheet, Wrench } from "lucide-react";

interface OficinaPanelProps {
  contactId: string;
}

interface VehicleRow {
  id: string;
  plate: string;
  brand: string;
  model: string;
  vehicle_type: string;
}

interface QuoteRow {
  id: string;
  quote_number: number;
  status: string;
}

interface WorkOrderRow {
  id: string;
  order_number: number;
  status: string;
}

export function OficinaPanel({ contactId }: OficinaPanelProps) {
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderRow[]>([]);

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    Promise.all([
      supabase
        .from("vehicles")
        .select("id, plate, brand, model, vehicle_type")
        .eq("current_contact_id", contactId)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("quotes")
        .select("id, quote_number, status")
        .eq("contact_id", contactId)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("work_orders")
        .select("id, order_number, status")
        .eq("contact_id", contactId)
        .order("created_at", { ascending: false })
        .limit(5),
    ]).then(([vRes, qRes, wRes]) => {
      if (!active) return;
      if (vRes.data) setVehicles(vRes.data as VehicleRow[]);
      if (qRes.data) setQuotes(qRes.data as QuoteRow[]);
      if (wRes.data) setWorkOrders(wRes.data as WorkOrderRow[]);
    });

    return () => {
      active = false;
    };
  }, [contactId]);

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <div className="flex items-center justify-between">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
          <Wrench className="h-3.5 w-3.5" />
          Oficina 360
        </h4>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <Link
          href="/vehicles"
          className="flex flex-col items-center gap-1 rounded-lg border border-border bg-card-2 p-2 text-[10px] font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
        >
          <CarFront className="h-3.5 w-3.5 text-primary" />
          <span>{vehicles.length} Veíc.</span>
        </Link>
        <Link
          href="/quotes"
          className="flex flex-col items-center gap-1 rounded-lg border border-border bg-card-2 p-2 text-[10px] font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
        >
          <FileSpreadsheet className="h-3.5 w-3.5 text-primary" />
          <span>{quotes.length} Orç.</span>
        </Link>
        <Link
          href="/work-orders"
          className="flex flex-col items-center gap-1 rounded-lg border border-border bg-card-2 p-2 text-[10px] font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
        >
          <ClipboardList className="h-3.5 w-3.5 text-primary" />
          <span>{workOrders.length} OS</span>
        </Link>
      </div>

      {vehicles.length > 0 && (
        <ul className="space-y-1">
          {vehicles.map((v) => (
            <li
              key={v.id}
              className="flex items-center justify-between rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
            >
              <span className="truncate font-medium text-foreground">
                {v.brand} {v.model}
              </span>
              <span className="ml-2 shrink-0 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                {v.plate}
              </span>
            </li>
          ))}
        </ul>
      )}

      {quotes.length > 0 && (
        <ul className="space-y-1">
          {quotes.map((q) => (
            <li
              key={q.id}
              className="flex items-center justify-between rounded-md border border-border bg-background px-2.5 py-1 text-xs"
            >
              <span className="text-foreground">Orçamento #{q.quote_number}</span>
              <span className="text-[10px] uppercase text-muted-foreground">
                {q.status}
              </span>
            </li>
          ))}
        </ul>
      )}

      {workOrders.length > 0 && (
        <ul className="space-y-1">
          {workOrders.map((w) => (
            <li
              key={w.id}
              className="flex items-center justify-between rounded-md border border-border bg-background px-2.5 py-1 text-xs"
            >
              <span className="text-foreground">OS #{w.order_number}</span>
              <span className="text-[10px] uppercase text-primary">
                {w.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
