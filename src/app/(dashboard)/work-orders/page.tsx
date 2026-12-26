import { ClipboardList, CheckCircle2, Clock, PackageSearch, Wrench } from "lucide-react";

const stages = [
  { key: "open", label: "Aberta", icon: ClipboardList, desc: "Criada a partir de orçamento aprovado de forma idempotente." },
  { key: "awaiting_parts", label: "Aguardando peças", icon: PackageSearch, desc: "Bloqueio ou sinalização de falta em `stock_reservations`." },
  { key: "in_progress", label: "Em execução", icon: Wrench, desc: "Apontamento de técnico, consumo de peças e checklist." },
  { key: "inspection", label: "Inspeção / Teste", icon: Clock, desc: "Checklist de saída com fotos e assinatura do responsável." },
  { key: "ready", label: "Pronta", icon: CheckCircle2, desc: "Aguardando faturamento, recebimento e entrega ao cliente." },
];

export default function WorkOrdersPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
          <ClipboardList className="h-6 w-6 text-primary" />
          Ordens de Serviço (OS)
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Fluxo operacional alinhado ao enum{" "}
          <code className="text-foreground">work_order_status_enum</code> da
          migration <code className="text-foreground">075_oficina360_core.sql</code>.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {stages.map((stage, index) => (
          <div
            key={stage.key}
            className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <stage.icon className="h-4 w-4" />
              </span>
              <span className="text-xs font-bold text-muted-foreground">
                0{index + 1}
              </span>
            </div>
            <h3 className="text-sm font-semibold text-foreground">
              {stage.label}
            </h3>
            <p className="text-xs text-muted-foreground">{stage.desc}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
        <p className="font-semibold text-foreground">
          Regras críticas já modeladas no banco e no domínio
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            Conversão idempotente via{" "}
            <code className="text-foreground">UNIQUE (account_id, idempotency_key)</code>{" "}
            e <code className="text-foreground">UNIQUE (source_quote_version_id)</code>.
          </li>
          <li>
            Aprovação parcial converte exclusivamente os itens autorizados pelo
            cliente (`buildWorkOrderFromApproval`).
          </li>
          <li>
            Garantia padrão configurável (90 dias) e eventos no{" "}
            <code className="text-foreground">outbox_events</code>.
          </li>
        </ul>
      </div>
    </div>
  );
}
