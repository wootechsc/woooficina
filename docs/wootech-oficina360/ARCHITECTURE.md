# WooTech — Oficina 360 (Arquitetura & Plano de Execução)

> Base técnica: **WaCRM v0.8.0** (`commit d5b642f`, licença MIT preservada)
> Identidade visual WooTech: **Laranja (`#ff6a00` / `oklch(0.685 0.215 42.5)`)**, **Branco (`#ffffff`)** e **Preto (`#0a0a0a`)**.

## 1. Inventário do código atual (Auditado em `d5b642f`)

| Camada | Estado encontrado | Ação |
|---|---|---|
| Framework | Next.js `16.4.6`, React `19.2.4`, TypeScript `6`, Tailwind `4`, Vitest `5.1.2`, Node `>=22.12` (local: `v22.17.1`) | Preservar e estender como monólito modular |
| Multi-tenancy | `accounts` + `account_members` + RLS via `is_account_member(account_id, min_role)` (migrations `017`, `055`, `068`, `072`, `073`, `074`) | Reutilizar `accounts` como **tenant** e `contacts` como **cliente** |
| Integridade cross-tenant | `idx_contacts_id_account` (`072_same_account_row_links.sql`) com FKs compostas `(contact_id, account_id)` | Estender o mesmo padrão para todas as tabelas do ERP |
| Segredos / Webhooks | Criptografia + rotação (`070`, `074`), assinatura HMAC em webhooks, SSRF guard (`pinned-fetch.ts`) | Preservar integralmente; auditar antes de produção |
| Internacionalização | `next-intl` com `messages/pt.json`, `en.json`, `es.json`, `ko.json` | Usar `NEXT_PUBLIC_APP_LOCALE=pt` como padrão operacional |
| Tema visual | Dois eixos ortogonais (`data-mode` + `data-theme`) em `globals.css` e `src/lib/themes.ts` | Tema padrão alterado para `wootech` (laranja/branco/preto) |

### Achados de atenção antes de produção
1. **Isolamento de filiais (`branches`)**: o WaCRM original isola por `account_id` (tenant), sem conceito de filial nem papéis granulares de oficina (mecânico, estoquista, comprador, fiscal, auditor). A migration `075_oficina360_core.sql` introduz `branches` mantendo compatibilidade com `accounts`.
2. **Permissões de banco (`064_explicit_api_grants.sql`)**: `ALTER DEFAULT PRIVILEGES` concede `SELECT, INSERT, UPDATE, DELETE` para `authenticated` — portanto **toda** tabela nova exige `ENABLE ROW LEVEL SECURITY` e políticas explícitas (`audit_logs` e `outbox_events` com restrição de mutação).
3. **Ambiente local**: `node_modules` e `.env.local` ainda não estão provisionados; nenhuma integração real com Supabase/Meta deve ser presumida como ativa sem credenciais válidas.

## 2. Reutilização de entidades e núcleo unificado (Carros + Motos)

Carros e motos compartilham **o mesmo núcleo de dados** (`vehicles`, `catalog_items`, `vehicle_fitments`, `quotes`, `work_orders`). Campos específicos são diferenciados por `vehicle_type` (`car`, `motorcycle`, `utility`, `truck`, `other`) e `specs JSONB` (ex.: `displacement_cc` para motos, `dot` / medida de pneu para autocenter, códigos `DTC` para autoelétrica).

```mermaid
flowchart TD
  ACC[accounts / tenant] --> BR[branches / filiais]
  ACC --> CT[contacts / clientes]
  CT --> VEH[vehicles / carros & motos]
  VEH --> OWN[vehicle_ownerships]
  ACC --> CAT[catalog_items / peças & serviços]
  CAT --> FIT[vehicle_fitments]
  CT --> QT[quotes]
  VEH --> QT
  QT --> QV[quote_versions]
  QV --> QI[quote_items]
  QV --> QA[quote_approvals]
  QV --> WO[work_orders]
  WO --> WOI[work_order_items]
  WO --> INS[inspections + inspection_media]
  CAT --> STK[stock_movements + stock_reservations]
  ACC --> OUT[outbox_events]
  ACC --> AUD[audit_logs]
```

## 3. Contrato de API v1 (planejado / próxima fase de rotas)

| Método | Rota | Responsabilidade |
|---|---|---|
| `POST` | `/api/v1/quotes` | Criar orçamento em rascunho vinculado a cliente, veículo e conversa opcional |
| `POST` | `/api/v1/quotes/:id/versions` | Criar nova versão imutável (valores recalculados no servidor em centavos) |
| `POST` | `/api/v1/quotes/:id/pdf` | Gerar PDF imutável com hash SHA-256, autor, data e CDC art. 40 |
| `POST` | `/api/v1/quotes/:id/send` | Enviar PDF + link seguro de aprovação via WhatsApp (com status real de envio) |
| `POST` | `/api/v1/quotes/:id/convert` | Converter itens aprovados em OS de forma idempotente + reservar estoque |
| `POST` | `/api/v1/work-orders/:id/status` | Transicionar etapa da OS emitindo evento em `outbox_events` |
| `GET` | `/api/v1/vehicles/:id/history` | Histórico consolidado (proprietários, orçamentos, OS, inspeções) |

## 4. Eventos de domínio (Outbox transacional)

- `quote.sent`
- `quote.approved` (inclui aprovação parcial e lista de `quote_item_id` aceitos)
- `work_order.created`
- `stock.reserved`
- `work_order.completed`
- `payment.confirmed`

## 5. Mapeamento de perfis e permissões (RBAC)

| Perfil Oficina 360 | Base WaCRM (`account_role_enum`) | Evolução prevista |
|---|---|---|
| Mega Admin | (externo / plataforma) | Acesso excepcional auditado em `audit_logs` |
| Super Admin | `owner` | Tenant, filiais, planos, equipe e alçadas |
| Admin | `admin` | Gestão da oficina e alçadas de desconto |
| Atendente / Consultor / Orçamentista / Mecânico / Estoquista / Comprador / Financeiro / Fiscal | `agent` | Tabela `branch_role_permissions` por ação e filial |
| Auditor | `viewer` | Somente leitura com acesso a logs |
| Cliente | (portal externo via token escopado) | Apenas seus veículos, documentos e aprovações |

## 6. Roadmap por fases

1. **Fase 1 (Executada nesta entrega)**: Tema WooTech (Laranja/Branco/Preto), metadata, migration P0 `075_oficina360_core.sql`, motor de domínio (`money.ts` + `quote-engine.ts`) com testes unitários, navegação e páginas operacionais iniciais (`/vehicles`, `/quotes`, `/work-orders`).
2. **Fase 2**: Rotas REST `/api/v1/*`, geração de PDF imutável, painel contextual de 3 colunas integrado ao `/inbox` para criar/enviar orçamento sem sair da conversa, link público de aprovação com token seguro.
3. **Fase 3**: Checklist com fotos e assinatura, agenda de boxes/elevadores/mecânicos, pátio Kanban, compras XML e financeiro (caixa, DRE, conciliação).
4. **Fase 4**: Integração fiscal (NF-e/NFC-e/NFS-e), PSP (PIX/boleto/cartão), portal do cliente e faturamento SaaS.
5. **Fase 5**: Agentes IA especializados WooTech com ferramentas tipadas, módulos avançados de motos, pneus, autoelétrica e frotas.
