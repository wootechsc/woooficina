-- ============================================================================
-- Migration 075: WooTech Oficina 360 — Core ERP Automotive Schema (P0)
-- ============================================================================
-- Design principles:
--   1. Reuses `public.accounts` as tenant and `public.contacts` as customer.
--   2. Every business table carries `account_id` and composite unique index
--      `(id, account_id)` so child FKs enforce same-tenant integrity at DB level.
--   3. All monetary amounts are stored as integer cents (`BIGINT`) — never FLOAT.
--   4. Unified core for cars & motorcycles via `vehicle_type` + `specs JSONB`.
--   5. Row Level Security enabled on every table using `is_account_member()`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE vehicle_type_enum AS ENUM ('car', 'motorcycle', 'utility', 'truck', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE catalog_item_type_enum AS ENUM ('part', 'moto_part', 'tire', 'accessory', 'fluid', 'service');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE quote_status_enum AS ENUM (
    'draft',
    'sent',
    'partially_approved',
    'approved',
    'rejected',
    'expired',
    'cancelled',
    'converted'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE work_order_status_enum AS ENUM (
    'open',
    'awaiting_parts',
    'in_progress',
    'inspection',
    'ready',
    'delivered',
    'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE stock_movement_type_enum AS ENUM (
    'inbound_purchase',
    'adjustment_in',
    'adjustment_out',
    'reservation',
    'reservation_release',
    'consumption',
    'return_in'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE inspection_stage_enum AS ENUM ('checkin', 'checkout');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 1. Branches (Filiais)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  document_cnpj TEXT,
  phone TEXT,
  address_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_headquarters BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, code)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_branches_id_account ON public.branches(id, account_id);

-- ----------------------------------------------------------------------------
-- 2. Vehicles (Unified Cars & Motorcycles) + Ownership History
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  branch_id UUID,
  current_contact_id UUID,
  vehicle_type vehicle_type_enum NOT NULL DEFAULT 'car',
  plate TEXT NOT NULL,
  vin TEXT,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  version TEXT,
  model_year SMALLINT,
  manufacture_year SMALLINT,
  color TEXT,
  engine TEXT,
  displacement_cc INTEGER CHECK (displacement_cc IS NULL OR displacement_cc > 0),
  fuel_type TEXT,
  odometer_km INTEGER NOT NULL DEFAULT 0 CHECK (odometer_km >= 0),
  specs JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, plate),
  FOREIGN KEY (branch_id, account_id) REFERENCES public.branches(id, account_id) ON DELETE SET NULL (branch_id),
  FOREIGN KEY (current_contact_id, account_id) REFERENCES public.contacts(id, account_id) ON DELETE SET NULL (current_contact_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_vehicles_id_account ON public.vehicles(id, account_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_account_contact ON public.vehicles(account_id, current_contact_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_account_type ON public.vehicles(account_id, vehicle_type);

CREATE TABLE IF NOT EXISTS public.vehicle_ownerships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL,
  contact_id UUID NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  notes TEXT,
  FOREIGN KEY (vehicle_id, account_id) REFERENCES public.vehicles(id, account_id) ON DELETE CASCADE,
  FOREIGN KEY (contact_id, account_id) REFERENCES public.contacts(id, account_id) ON DELETE CASCADE
);

-- ----------------------------------------------------------------------------
-- 3. Catalog Items (Parts, Moto Parts, Tires, Services) + Fitments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.catalog_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  branch_id UUID,
  sku TEXT NOT NULL,
  barcode TEXT,
  item_type catalog_item_type_enum NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  unit TEXT NOT NULL DEFAULT 'UN',
  ncm TEXT,
  cest TEXT,
  service_code TEXT,
  cost_cents BIGINT NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
  sale_price_cents BIGINT NOT NULL DEFAULT 0 CHECK (sale_price_cents >= 0),
  stock_on_hand INTEGER NOT NULL DEFAULT 0 CHECK (stock_on_hand >= 0),
  stock_reserved INTEGER NOT NULL DEFAULT 0 CHECK (stock_reserved >= 0),
  min_stock INTEGER NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, sku),
  CHECK (stock_reserved <= stock_on_hand),
  FOREIGN KEY (branch_id, account_id) REFERENCES public.branches(id, account_id) ON DELETE SET NULL (branch_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_catalog_items_id_account ON public.catalog_items(id, account_id);

CREATE TABLE IF NOT EXISTS public.vehicle_fitments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  catalog_item_id UUID NOT NULL,
  vehicle_type vehicle_type_enum NOT NULL,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  year_from SMALLINT,
  year_to SMALLINT,
  engine TEXT,
  displacement_cc INTEGER,
  notes TEXT,
  FOREIGN KEY (catalog_item_id, account_id) REFERENCES public.catalog_items(id, account_id) ON DELETE CASCADE
);

-- ----------------------------------------------------------------------------
-- 4. Quotes (Versioned, Immutable Approved Versions, Integer Cents)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  branch_id UUID,
  contact_id UUID NOT NULL,
  vehicle_id UUID,
  conversation_id UUID REFERENCES public.conversations(id) ON DELETE SET NULL,
  quote_number BIGINT NOT NULL,
  status quote_status_enum NOT NULL DEFAULT 'draft',
  current_version_number INTEGER NOT NULL DEFAULT 1 CHECK (current_version_number >= 1),
  valid_until TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, quote_number),
  FOREIGN KEY (branch_id, account_id) REFERENCES public.branches(id, account_id) ON DELETE SET NULL (branch_id),
  FOREIGN KEY (contact_id, account_id) REFERENCES public.contacts(id, account_id) ON DELETE RESTRICT,
  FOREIGN KEY (vehicle_id, account_id) REFERENCES public.vehicles(id, account_id) ON DELETE SET NULL (vehicle_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_quotes_id_account ON public.quotes(id, account_id);
CREATE INDEX IF NOT EXISTS idx_quotes_account_status ON public.quotes(account_id, status);

CREATE TABLE IF NOT EXISTS public.quote_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  quote_id UUID NOT NULL,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  subtotal_parts_cents BIGINT NOT NULL DEFAULT 0 CHECK (subtotal_parts_cents >= 0),
  subtotal_labor_cents BIGINT NOT NULL DEFAULT 0 CHECK (subtotal_labor_cents >= 0),
  discount_cents BIGINT NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  total_cents BIGINT NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  payment_terms TEXT,
  delivery_deadline_hours INTEGER CHECK (delivery_deadline_hours IS NULL OR delivery_deadline_hours >= 0),
  notes TEXT,
  pdf_storage_path TEXT,
  pdf_sha256 TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (quote_id, version_number),
  CHECK (discount_cents <= subtotal_parts_cents + subtotal_labor_cents),
  CHECK (total_cents = (subtotal_parts_cents + subtotal_labor_cents - discount_cents)),
  FOREIGN KEY (quote_id, account_id) REFERENCES public.quotes(id, account_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_quote_versions_id_account ON public.quote_versions(id, account_id);

CREATE TABLE IF NOT EXISTS public.quote_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  quote_version_id UUID NOT NULL,
  catalog_item_id UUID,
  item_type catalog_item_type_enum NOT NULL,
  description TEXT NOT NULL,
  quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
  unit_price_cents BIGINT NOT NULL CHECK (unit_price_cents >= 0),
  discount_cents BIGINT NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  line_total_cents BIGINT NOT NULL CHECK (line_total_cents >= 0),
  is_approved BOOLEAN,
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (quote_version_id, account_id) REFERENCES public.quote_versions(id, account_id) ON DELETE CASCADE,
  FOREIGN KEY (catalog_item_id, account_id) REFERENCES public.catalog_items(id, account_id) ON DELETE SET NULL (catalog_item_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_quote_items_id_account ON public.quote_items(id, account_id);

CREATE TABLE IF NOT EXISTS public.quote_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  quote_version_id UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  approved_item_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'partially_approved', 'rejected')),
  decided_by_name TEXT,
  decided_by_document TEXT,
  decided_ip INET,
  decided_user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (quote_version_id, account_id) REFERENCES public.quote_versions(id, account_id) ON DELETE CASCADE
);

-- ----------------------------------------------------------------------------
-- 5. Work Orders (Ordens de Serviço) — Idempotent conversion from quote
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.work_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  branch_id UUID,
  contact_id UUID NOT NULL,
  vehicle_id UUID,
  source_quote_version_id UUID,
  idempotency_key TEXT,
  order_number BIGINT NOT NULL,
  status work_order_status_enum NOT NULL DEFAULT 'open',
  assigned_technician_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  promised_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  warranty_days INTEGER NOT NULL DEFAULT 90 CHECK (warranty_days >= 0),
  total_parts_cents BIGINT NOT NULL DEFAULT 0 CHECK (total_parts_cents >= 0),
  total_labor_cents BIGINT NOT NULL DEFAULT 0 CHECK (total_labor_cents >= 0),
  discount_cents BIGINT NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  total_cents BIGINT NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  customer_complaint TEXT,
  technical_diagnosis TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, order_number),
  UNIQUE (account_id, idempotency_key),
  UNIQUE (source_quote_version_id),
  FOREIGN KEY (branch_id, account_id) REFERENCES public.branches(id, account_id) ON DELETE SET NULL (branch_id),
  FOREIGN KEY (contact_id, account_id) REFERENCES public.contacts(id, account_id) ON DELETE RESTRICT,
  FOREIGN KEY (vehicle_id, account_id) REFERENCES public.vehicles(id, account_id) ON DELETE SET NULL (vehicle_id),
  FOREIGN KEY (source_quote_version_id, account_id) REFERENCES public.quote_versions(id, account_id) ON DELETE SET NULL (source_quote_version_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_work_orders_id_account ON public.work_orders(id, account_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_account_status ON public.work_orders(account_id, status);

CREATE TABLE IF NOT EXISTS public.work_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  work_order_id UUID NOT NULL,
  catalog_item_id UUID,
  source_quote_item_id UUID,
  item_type catalog_item_type_enum NOT NULL,
  description TEXT NOT NULL,
  quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
  unit_price_cents BIGINT NOT NULL CHECK (unit_price_cents >= 0),
  discount_cents BIGINT NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  line_total_cents BIGINT NOT NULL CHECK (line_total_cents >= 0),
  FOREIGN KEY (work_order_id, account_id) REFERENCES public.work_orders(id, account_id) ON DELETE CASCADE,
  FOREIGN KEY (catalog_item_id, account_id) REFERENCES public.catalog_items(id, account_id) ON DELETE SET NULL (catalog_item_id),
  FOREIGN KEY (source_quote_item_id, account_id) REFERENCES public.quote_items(id, account_id) ON DELETE SET NULL (source_quote_item_id)
);

-- ----------------------------------------------------------------------------
-- 6. Stock Reservations & Movements
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stock_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  catalog_item_id UUID NOT NULL,
  work_order_id UUID NOT NULL,
  quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'consumed', 'released')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (catalog_item_id, account_id) REFERENCES public.catalog_items(id, account_id) ON DELETE RESTRICT,
  FOREIGN KEY (work_order_id, account_id) REFERENCES public.work_orders(id, account_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  catalog_item_id UUID NOT NULL,
  work_order_id UUID,
  movement_type stock_movement_type_enum NOT NULL,
  quantity_delta NUMERIC(12, 3) NOT NULL,
  unit_cost_cents BIGINT CHECK (unit_cost_cents IS NULL OR unit_cost_cents >= 0),
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (catalog_item_id, account_id) REFERENCES public.catalog_items(id, account_id) ON DELETE RESTRICT,
  FOREIGN KEY (work_order_id, account_id) REFERENCES public.work_orders(id, account_id) ON DELETE SET NULL (work_order_id)
);

-- ----------------------------------------------------------------------------
-- 7. Inspections (Checklist de entrada e saída)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  work_order_id UUID NOT NULL,
  stage inspection_stage_enum NOT NULL,
  odometer_km INTEGER CHECK (odometer_km IS NULL OR odometer_km >= 0),
  fuel_level_percent SMALLINT CHECK (fuel_level_percent IS NULL OR (fuel_level_percent >= 0 AND fuel_level_percent <= 100)),
  checklist_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  signature_storage_path TEXT,
  signed_by_name TEXT,
  signed_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (work_order_id, account_id) REFERENCES public.work_orders(id, account_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_inspections_id_account ON public.inspections(id, account_id);

CREATE TABLE IF NOT EXISTS public.inspection_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  inspection_id UUID NOT NULL,
  storage_path TEXT NOT NULL,
  caption TEXT,
  damage_marker_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (inspection_id, account_id) REFERENCES public.inspections(id, account_id) ON DELETE CASCADE
);

-- ----------------------------------------------------------------------------
-- 8. Audit Logs & Transactional Outbox Events
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_account_created ON public.audit_logs(account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.outbox_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  aggregate_type TEXT NOT NULL,
  aggregate_id UUID NOT NULL,
  dedup_key TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'processed', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error TEXT,
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, dedup_key)
);

CREATE INDEX IF NOT EXISTS idx_outbox_pending ON public.outbox_events(status, available_at) WHERE status = 'pending';

-- ----------------------------------------------------------------------------
-- 9. Row Level Security (strict account isolation)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'branches',
    'vehicles',
    'vehicle_ownerships',
    'catalog_items',
    'vehicle_fitments',
    'quotes',
    'quote_versions',
    'quote_items',
    'quote_approvals',
    'work_orders',
    'work_order_items',
    'stock_reservations',
    'stock_movements',
    'inspections',
    'inspection_media'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_select', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_insert', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_update', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_delete', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT USING (is_account_member(account_id));',
      tbl || '_select', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (is_account_member(account_id, ''agent''));',
      tbl || '_insert', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE USING (is_account_member(account_id, ''agent''));',
      tbl || '_update', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE USING (is_account_member(account_id, ''admin''));',
      tbl || '_delete', tbl
    );
  END LOOP;
END $$;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_logs_select ON public.audit_logs;
DROP POLICY IF EXISTS audit_logs_insert ON public.audit_logs;
CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT USING (is_account_member(account_id, 'admin'));
CREATE POLICY audit_logs_insert ON public.audit_logs FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
REVOKE UPDATE, DELETE ON public.audit_logs FROM authenticated;

ALTER TABLE public.outbox_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS outbox_events_select ON public.outbox_events;
CREATE POLICY outbox_events_select ON public.outbox_events FOR SELECT USING (is_account_member(account_id, 'admin'));
REVOKE INSERT, UPDATE, DELETE ON public.outbox_events FROM authenticated;
