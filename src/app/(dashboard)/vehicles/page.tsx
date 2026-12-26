import { Bike, CarFront, Database, ShieldCheck } from "lucide-react";

const specs = [
  {
    icon: CarFront,
    title: "Carros, utilitários e frotas",
    desc: "Placa, chassi (VIN), motor, ano/modelo, quilometragem, medidas de pneu/DOT e histórico de propriedade.",
  },
  {
    icon: Bike,
    title: "Motos e motopeças",
    desc: "Cilindrada (cc), compatibilidade em `vehicle_fitments`, kits de transmissão e revisões no mesmo núcleo.",
  },
  {
    icon: ShieldCheck,
    title: "Isolamento multi-tenant (RLS)",
    desc: "FKs compostas `(id, account_id)` garantem que um tenant nunca referencie ou leia veículos de outro.",
  },
];

export default function VehiclesPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
          <CarFront className="h-6 w-6 text-primary" />
          Veículos — Núcleo Unificado
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Cadastro compartilhado para oficinas de carros e motos na estrutura{" "}
          <code className="text-foreground">public.vehicles</code>.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {specs.map((item) => (
          <div
            key={item.title}
            className="rounded-xl border border-border bg-card p-5 space-y-2"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <item.icon className="h-5 w-5" />
            </div>
            <h3 className="font-semibold text-foreground">{item.title}</h3>
            <p className="text-sm text-muted-foreground">{item.desc}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-primary/30 bg-card p-5 flex items-start gap-3">
        <Database className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div className="space-y-1 text-sm">
          <p className="font-semibold text-foreground">
            Status da integração de banco de dados
          </p>
          <p className="text-muted-foreground">
            A migration{" "}
            <code className="text-foreground">
              supabase/migrations/075_oficina360_core.sql
            </code>{" "}
            está pronta para revisão e aplicação. Nenhuma operação fictícia de
            gravação foi adicionada — o CRUD real será conectado nas rotas{" "}
            <code className="text-foreground">/api/v1/vehicles</code> após a
            configuração do Supabase.
          </p>
        </div>
      </div>
    </div>
  );
}
