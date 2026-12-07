-- GusGus: Esquema completo de Supabase PostgreSQL, RLS, Funciones RPC y Buckets Privados
-- Único administrador permitido: yobanihuaman2004@gmail.com (con correo confirmado)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Función is_admin() sin tabla de roles
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND lower(u.email) = 'yobanihuaman2004@gmail.com'
      AND u.email_confirmed_at IS NOT NULL
  );
$$;

-- 2. Tablas principales
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  name text NOT NULL,
  phone text NOT NULL DEFAULT '000000000',
  avatar_url text,
  verified boolean NOT NULL DEFAULT false,
  identity_status text NOT NULL DEFAULT 'no_verificado' CHECK (identity_status IN ('no_verificado', 'pendiente', 'verificado', 'rechazado')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Migración segura para bases existentes sin borrar ningún perfil
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS identity_doc_path text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Creación automática e idempotente de perfil cuando se registra un usuario en Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
  v_phone text;
BEGIN
  v_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'Usuario GusGus'
  );
  v_phone := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'phone'), ''),
    '000000000'
  );

  INSERT INTO public.profiles (id, email, name, phone, verified, identity_status, created_at, updated_at)
  VALUES (
    NEW.id,
    lower(NEW.email),
    v_name,
    v_phone,
    false,
    'no_verificado',
    COALESCE(NEW.created_at, now()),
    now()
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Protección de campos sensibles al actualizar el propio perfil (nadie puede auto-verificarse)
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    NEW.verified := OLD.verified;
    NEW.identity_status := OLD.identity_status;
    NEW.id := OLD.id;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_sensitive_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_sensitive_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_fields();

-- Reparación idempotente del propio perfil si un usuario ya existe en Auth pero falta su fila en profiles
CREATE OR REPLACE FUNCTION public.ensure_own_profile()
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_auth_user auth.users%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF FOUND THEN
    RETURN v_profile;
  END IF;

  SELECT * INTO v_auth_user FROM auth.users WHERE id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuario no encontrado en Auth';
  END IF;

  INSERT INTO public.profiles (id, email, name, phone, verified, identity_status, created_at, updated_at)
  VALUES (
    v_uid,
    lower(v_auth_user.email),
    COALESCE(NULLIF(trim(v_auth_user.raw_user_meta_data->>'name'), ''), split_part(COALESCE(v_auth_user.email, 'Usuario'), '@', 1)),
    COALESCE(NULLIF(trim(v_auth_user.raw_user_meta_data->>'phone'), ''), '000000000'),
    false,
    'no_verificado',
    COALESCE(v_auth_user.created_at, now()),
    now()
  )
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  RETURN v_profile;
END;
$$;

-- Backfill seguro: repara perfiles faltantes de usuarios ya existentes en Supabase Auth sin sobrescribir perfiles existentes
INSERT INTO public.profiles (id, email, name, phone, verified, identity_status, created_at, updated_at)
SELECT
  u.id,
  lower(u.email),
  COALESCE(NULLIF(trim(u.raw_user_meta_data->>'name'), ''), split_part(COALESCE(u.email, 'Usuario'), '@', 1)),
  COALESCE(NULLIF(trim(u.raw_user_meta_data->>'phone'), ''), '000000000'),
  false,
  'no_verificado',
  COALESCE(u.created_at, now()),
  now()
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.app_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  banco text NOT NULL DEFAULT 'BCP - Banco de Crédito del Perú',
  titular text NOT NULL DEFAULT 'GusGus Custodia Perú',
  cci text NOT NULL DEFAULT '',
  qr_url text DEFAULT '',
  commission_rate numeric(5,4) NOT NULL DEFAULT 0.1000 CHECK (commission_rate >= 0 AND commission_rate <= 0.50),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.admin_digital_qrs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_name text NOT NULL,
  account_label text NOT NULL DEFAULT '',
  holder_name text NOT NULL DEFAULT '',
  qr_path text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_payout_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  account_type text NOT NULL CHECK (account_type IN ('banco', 'billetera_digital')),
  institution text NOT NULL,
  account_number text NOT NULL,
  holder_name text NOT NULL,
  qr_path text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^GG-[A-Z2-9]{8}$'),
  kind text NOT NULL CHECK (kind IN ('producto', 'entrada')),
  creator_role text NOT NULL DEFAULT 'vendedor' CHECK (creator_role IN ('vendedor', 'comprador')),
  seller uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  buyer uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  title text NOT NULL,
  description text NOT NULL,
  price numeric(12,2) NOT NULL CHECK (price > 0),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  commission numeric(12,2) NOT NULL CHECK (commission >= 0),
  buyer_fee numeric(12,2) NOT NULL DEFAULT 0,
  seller_fee numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'disponible' CHECK (status IN (
    'disponible', 'pendiente_pago', 'comprobante_enviado',
    'pago_verificado', 'enviado', 'recibido',
    'en_disputa', 'completado', 'devuelto', 'cancelado', 'expirado'
  )),
  photos text[] NOT NULL DEFAULT '{}',
  shipping_proof_path text,
  shipping_tracking text,
  received_photos text[] NOT NULL DEFAULT '{}',
  payment_proof_path text,
  reference_code text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '48 hours'),
  -- Campos específicos para entradas
  event_name text,
  event_type text CHECK (event_type IS NULL OR event_type IN ('concierto', 'evento', 'deportivo')),
  event_date timestamptz,
  venue text,
  sector text,
  quantity integer DEFAULT 1,
  original_price numeric(12,2),
  ticket_file_path text,
  ticket_hash text,
  confirmed_deposit_amount numeric(12,2),
  confirmed_seller_net numeric(12,2),
  commission_rate numeric(5,4) NOT NULL DEFAULT 0.1000,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS commission_rate numeric(5,4) NOT NULL DEFAULT 0.1000;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Índice único parcial para impedir reventa duplicada de la misma entrada
CREATE UNIQUE INDEX IF NOT EXISTS deals_unique_active_ticket_hash
ON public.deals (ticket_hash)
WHERE ticket_hash IS NOT NULL AND status NOT IN ('cancelado', 'expirado', 'devuelto');

CREATE TABLE IF NOT EXISTS public.deal_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  tipo text NOT NULL,
  nota text,
  photo_paths text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.wallet_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  deal_id uuid NOT NULL REFERENCES public.deals(id),
  tipo text NOT NULL CHECK (tipo IN (
    'garantia_comprador', 'garantia_vendedor',
    'cobrado_vendedor', 'comision', 'devolucion'
  )),
  monto numeric(12,2) NOT NULL,
  operacion text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.code_lookup_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  success boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Activar RLS en todas las tablas
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_digital_qrs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_payout_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.code_lookup_attempts ENABLE ROW LEVEL SECURITY;

-- Políticas para profiles
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_admin());
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "profiles_update_own_safe" ON public.profiles;
CREATE POLICY "profiles_update_own_safe" ON public.profiles
  FOR UPDATE USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (auth.uid() = id OR public.is_admin());

-- Políticas para app_settings y QRs digitales del administrador (lectura autenticada, escritura solo admin)
DROP POLICY IF EXISTS "settings_read_authenticated" ON public.app_settings;
CREATE POLICY "settings_read_authenticated" ON public.app_settings
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "settings_write_admin" ON public.app_settings;
CREATE POLICY "settings_write_admin" ON public.app_settings
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin_digital_qrs_read_authenticated" ON public.admin_digital_qrs;
CREATE POLICY "admin_digital_qrs_read_authenticated" ON public.admin_digital_qrs
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "admin_digital_qrs_write_admin" ON public.admin_digital_qrs;
CREATE POLICY "admin_digital_qrs_write_admin" ON public.admin_digital_qrs
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Políticas estrictas para cuentas bancarias / billeteras de usuarios (solo dueño o administrador único)
DROP POLICY IF EXISTS "user_payout_accounts_select_own_or_admin" ON public.user_payout_accounts;
CREATE POLICY "user_payout_accounts_select_own_or_admin" ON public.user_payout_accounts
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());
DROP POLICY IF EXISTS "user_payout_accounts_insert_own" ON public.user_payout_accounts;
CREATE POLICY "user_payout_accounts_insert_own" ON public.user_payout_accounts
  FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "user_payout_accounts_delete_own" ON public.user_payout_accounts;
CREATE POLICY "user_payout_accounts_delete_own" ON public.user_payout_accounts
  FOR DELETE USING (auth.uid() = user_id);

-- Políticas para deals (NO existe lectura general; solo participante o admin)
DROP POLICY IF EXISTS "deals_select_participants_or_admin" ON public.deals;
CREATE POLICY "deals_select_participants_or_admin" ON public.deals
  FOR SELECT USING (auth.uid() = seller OR auth.uid() = buyer OR public.is_admin());
DROP POLICY IF EXISTS "deals_insert_creator" ON public.deals;
CREATE POLICY "deals_insert_creator" ON public.deals
  FOR INSERT WITH CHECK (auth.uid() = seller OR auth.uid() = buyer);

-- Políticas para deal_events
DROP POLICY IF EXISTS "deal_events_select_participants_or_admin" ON public.deal_events;
CREATE POLICY "deal_events_select_participants_or_admin" ON public.deal_events
  FOR SELECT USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.deals d
      WHERE d.id = deal_id AND (d.seller = auth.uid() OR d.buyer = auth.uid())
    )
  );

-- Políticas para wallet_movements (solo lectura propia o admin; nadie inserta/edita/borra desde el cliente)
DROP POLICY IF EXISTS "wallet_select_own_or_admin" ON public.wallet_movements;
CREATE POLICY "wallet_select_own_or_admin" ON public.wallet_movements
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- 4. Funciones RPC seguras (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.get_deal_by_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_fail_count integer;
  v_deal public.deals%ROWTYPE;
  v_creator public.profiles%ROWTYPE;
  v_short_name text;
  v_creator_role text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  SELECT count(*) INTO v_fail_count
  FROM public.code_lookup_attempts
  WHERE user_id = v_uid AND success = false AND created_at > now() - interval '1 hour';

  IF v_fail_count >= 5 THEN
    RAISE EXCEPTION 'Límite de intentos alcanzado. Intenta nuevamente en 1 hora.';
  END IF;

  SELECT * INTO v_deal FROM public.deals WHERE upper(code) = upper(trim(p_code));

  IF NOT FOUND OR v_deal.status <> 'disponible' OR v_deal.expires_at < now() THEN
    INSERT INTO public.code_lookup_attempts (user_id, success) VALUES (v_uid, false);
    RAISE EXCEPTION 'Código inválido, expirado o ya utilizado.';
  END IF;

  IF v_deal.seller = v_uid OR v_deal.buyer = v_uid THEN
    RAISE EXCEPTION 'No puedes aceptar tu propio trato.';
  END IF;

  INSERT INTO public.code_lookup_attempts (user_id, success) VALUES (v_uid, true);

  v_creator_role := CASE WHEN v_deal.seller IS NULL THEN 'comprador' ELSE 'vendedor' END;
  SELECT * INTO v_creator FROM public.profiles WHERE id = COALESCE(v_deal.seller, v_deal.buyer);
  v_short_name := split_part(v_creator.name, ' ', 1) || ' ' || left(split_part(v_creator.name, ' ', 2), 1) || '.';

  RETURN jsonb_build_object(
    'id', v_deal.id,
    'code', v_deal.code,
    'kind', v_deal.kind,
    'creator_role', v_creator_role,
    'expected_acceptor_role', CASE WHEN v_creator_role = 'vendedor' THEN 'comprador' ELSE 'vendedor' END,
    'title', v_deal.title,
    'description', v_deal.description,
    'price', v_deal.price,
    'amount', v_deal.amount,
    'commission', v_deal.commission,
    'buyer_fee', v_deal.buyer_fee,
    'seller_fee', v_deal.seller_fee,
    'photos', v_deal.photos,
    'expires_at', v_deal.expires_at,
    'creator_display', trim(v_short_name),
    'creator_verified', v_creator.verified,
    'seller_display', trim(v_short_name),
    'seller_verified', v_creator.verified,
    'event_name', v_deal.event_name,
    'event_type', v_deal.event_type,
    'event_date', v_deal.event_date,
    'venue', v_deal.venue,
    'sector', v_deal.sector,
    'quantity', v_deal.quantity,
    'original_price', v_deal.original_price
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_deal(p_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_deal public.deals%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  SELECT * INTO v_deal FROM public.deals WHERE upper(code) = upper(trim(p_code)) FOR UPDATE;
  IF NOT FOUND OR v_deal.status <> 'disponible' OR v_deal.expires_at < now() THEN
    RAISE EXCEPTION 'Trato no disponible';
  END IF;
  IF v_deal.seller = v_uid OR v_deal.buyer = v_uid THEN
    RAISE EXCEPTION 'No puedes aceptar tu propio trato';
  END IF;

  IF v_deal.seller IS NULL THEN
    UPDATE public.deals
    SET seller = v_uid, status = 'pendiente_pago'
    WHERE id = v_deal.id;

    INSERT INTO public.deal_events (deal_id, user_id, tipo, nota)
    VALUES (v_deal.id, v_uid, 'trato_aceptado', 'Vendedor aceptó el trato con GusGus');
  ELSE
    UPDATE public.deals
    SET buyer = v_uid, status = 'pendiente_pago'
    WHERE id = v_deal.id;

    INSERT INTO public.deal_events (deal_id, user_id, tipo, nota)
    VALUES (v_deal.id, v_uid, 'trato_aceptado', 'Comprador aceptó el trato con GusGus');
  END IF;

  RETURN v_deal.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_payment(
  p_deal_id uuid,
  p_monto_confirmado numeric DEFAULT NULL,
  p_numero_operacion text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal public.deals%ROWTYPE;
  v_buyer_total numeric(12,2);
  v_seller_net numeric(12,2);
  v_expected_total numeric(12,2);
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Solo administrador'; END IF;
  SELECT * INTO v_deal FROM public.deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND OR v_deal.status <> 'comprobante_enviado' THEN
    RAISE EXCEPTION 'Estado inválido para verificar pago';
  END IF;

  v_expected_total := v_deal.amount + v_deal.buyer_fee;
  v_buyer_total := round(coalesce(p_monto_confirmado, v_expected_total), 2);
  IF v_buyer_total <= 0 THEN RAISE EXCEPTION 'Monto confirmado inválido'; END IF;

  IF abs(v_buyer_total - v_expected_total) < 0.01 THEN
    v_seller_net := v_deal.amount - v_deal.seller_fee;
  ELSE
    v_seller_net := greatest(0, round(v_buyer_total - v_deal.commission, 2));
  END IF;

  UPDATE public.deals
  SET status = 'pago_verificado',
      confirmed_deposit_amount = v_buyer_total,
      confirmed_seller_net = v_seller_net
  WHERE id = p_deal_id;

  INSERT INTO public.wallet_movements (user_id, deal_id, tipo, monto, operacion)
  VALUES
    (v_deal.buyer, p_deal_id, 'garantia_comprador', v_buyer_total, p_numero_operacion),
    (v_deal.seller, p_deal_id, 'garantia_vendedor', v_seller_net, p_numero_operacion);

  INSERT INTO public.deal_events (deal_id, user_id, tipo, nota)
  VALUES (
    p_deal_id,
    auth.uid(),
    'pago_verificado',
    'Administrador confirmó que llegó S/ ' || v_buyer_total::text || ' a su cuenta CCI y quedó retenido en garantía'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.release_payment(p_deal_id uuid, p_numero_operacion text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal public.deals%ROWTYPE;
  v_buyer_total numeric(12,2);
  v_seller_net numeric(12,2);
  v_commission numeric(12,2);
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Solo administrador'; END IF;
  IF length(trim(coalesce(p_numero_operacion, ''))) < 3 THEN
    RAISE EXCEPTION 'Número de operación obligatorio';
  END IF;

  SELECT * INTO v_deal FROM public.deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trato no encontrado'; END IF;

  IF v_deal.status NOT IN ('recibido', 'en_disputa') THEN
    RAISE EXCEPTION 'El desembolso requiere confirmación con foto del comprador o resolución de disputa';
  END IF;

  IF v_deal.status = 'recibido' AND (v_deal.shipping_proof_path IS NULL OR array_length(v_deal.received_photos, 1) IS NULL) THEN
    RAISE EXCEPTION 'Faltan pruebas fotográficas de envío o recepción';
  END IF;

  v_buyer_total := coalesce(v_deal.confirmed_deposit_amount, v_deal.amount + v_deal.buyer_fee);
  v_seller_net := coalesce(v_deal.confirmed_seller_net, v_deal.amount - v_deal.seller_fee);
  v_commission := greatest(0, round(v_buyer_total - v_seller_net, 2));

  UPDATE public.deals SET status = 'completado' WHERE id = p_deal_id;

  INSERT INTO public.wallet_movements (user_id, deal_id, tipo, monto, operacion)
  VALUES
    (v_deal.buyer, p_deal_id, 'garantia_comprador', -v_buyer_total, p_numero_operacion),
    (v_deal.seller, p_deal_id, 'garantia_vendedor', -v_seller_net, p_numero_operacion),
    (v_deal.seller, p_deal_id, 'cobrado_vendedor', v_seller_net, p_numero_operacion),
    (auth.uid(), p_deal_id, 'comision', v_commission, p_numero_operacion);

  INSERT INTO public.deal_events (deal_id, user_id, tipo, nota)
  VALUES (p_deal_id, auth.uid(), 'desembolsado', 'Desembolsado al vendedor · Op: ' || p_numero_operacion);
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_payment(p_deal_id uuid, p_numero_operacion text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal public.deals%ROWTYPE;
  v_buyer_total numeric(12,2);
  v_seller_net numeric(12,2);
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Solo administrador'; END IF;
  SELECT * INTO v_deal FROM public.deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND OR v_deal.status NOT IN ('pago_verificado', 'enviado', 'recibido', 'en_disputa') THEN
    RAISE EXCEPTION 'Estado inválido para devolución';
  END IF;

  v_buyer_total := coalesce(v_deal.confirmed_deposit_amount, v_deal.amount + v_deal.buyer_fee);
  v_seller_net := coalesce(v_deal.confirmed_seller_net, v_deal.amount - v_deal.seller_fee);

  UPDATE public.deals SET status = 'devuelto' WHERE id = p_deal_id;

  INSERT INTO public.wallet_movements (user_id, deal_id, tipo, monto, operacion)
  VALUES
    (v_deal.buyer, p_deal_id, 'garantia_comprador', -v_buyer_total, p_numero_operacion),
    (v_deal.seller, p_deal_id, 'garantia_vendedor', -v_seller_net, p_numero_operacion),
    (v_deal.buyer, p_deal_id, 'devolucion', v_buyer_total, p_numero_operacion);

  INSERT INTO public.deal_events (deal_id, user_id, tipo, nota)
  VALUES (p_deal_id, auth.uid(), 'devolucion', 'Devolución ejecutada · Op: ' || coalesce(p_numero_operacion, 'N/A'));
END;
$$;

-- 5. Buckets de Storage (Supabase)
INSERT INTO storage.buckets (id, name, public) VALUES
  ('avatars', 'avatars', true),
  ('qr', 'qr', true),
  ('deal-photos', 'deal-photos', false),
  ('tickets', 'tickets', false),
  ('proofs', 'proofs', false)
ON CONFLICT (id) DO NOTHING;

-- 6. Notificaciones, solicitudes de eliminación y NORT II exclusivo del administrador
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  kind text NOT NULL DEFAULT 'trato',
  deal_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifications_owner_read" ON public.notifications;
CREATE POLICY "notifications_owner_read" ON public.notifications
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "notifications_owner_update" ON public.notifications;
CREATE POLICY "notifications_owner_update" ON public.notifications
  FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  email text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'procesada', 'rechazada')),
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "deletion_requests_owner_insert" ON public.account_deletion_requests;
CREATE POLICY "deletion_requests_owner_insert" ON public.account_deletion_requests
  FOR INSERT WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "deletion_requests_owner_or_admin_read" ON public.account_deletion_requests;
CREATE POLICY "deletion_requests_owner_or_admin_read" ON public.account_deletion_requests
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "deletion_requests_admin_update" ON public.account_deletion_requests;
CREATE POLICY "deletion_requests_admin_update" ON public.account_deletion_requests
  FOR UPDATE USING (public.is_admin());

CREATE TABLE IF NOT EXISTS public.nort_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.nort_conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "nort_conversations_admin_only" ON public.nort_conversations;
CREATE POLICY "nort_conversations_admin_only" ON public.nort_conversations
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TABLE IF NOT EXISTS public.nort_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.nort_conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('admin', 'assistant')),
  content text NOT NULL,
  alert_level text DEFAULT 'normal',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.nort_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "nort_messages_admin_only" ON public.nort_messages;
CREATE POLICY "nort_messages_admin_only" ON public.nort_messages
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TABLE IF NOT EXISTS public.deal_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.deal_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "deal_reports_insert_participant" ON public.deal_reports;
CREATE POLICY "deal_reports_insert_participant" ON public.deal_reports
  FOR INSERT WITH CHECK (reporter_id = auth.uid());

DROP POLICY IF EXISTS "deal_reports_select_admin_or_reporter" ON public.deal_reports;
CREATE POLICY "deal_reports_select_admin_or_reporter" ON public.deal_reports
  FOR SELECT USING (reporter_id = auth.uid() OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.security_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL,
  severity text NOT NULL DEFAULT 'media',
  ip_masked text,
  path text,
  detail text NOT NULL,
  blocked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.security_events ADD COLUMN IF NOT EXISTS path text;

ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "security_events_admin_only" ON public.security_events;
CREATE POLICY "security_events_admin_only" ON public.security_events
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 7. Seguimiento oficial de envíos, análisis IA de producto/boleta e historial persistente de GUSS
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS shipping_carrier text;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS shipment_state text;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS carrier_status_detail text;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS carrier_checked_at timestamptz;

CREATE TABLE IF NOT EXISTS public.deal_ai_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  analysis_type text NOT NULL CHECK (analysis_type IN ('product_visual', 'shipping_ocr')),
  actor_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  verdict text NOT NULL,
  motivo text NOT NULL,
  buyer_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  admin_detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  raw_carrier text,
  masked_tracking text,
  shipment_state text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.deal_ai_analyses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "deal_ai_analyses_participants_or_admin" ON public.deal_ai_analyses;
CREATE POLICY "deal_ai_analyses_participants_or_admin" ON public.deal_ai_analyses
  FOR SELECT USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.deals d
      WHERE d.id = deal_id AND (d.seller = auth.uid() OR d.buyer = auth.uid())
    )
  );

CREATE TABLE IF NOT EXISTS public.guss_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Asistencia GusGus',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.guss_conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "guss_conversations_own_or_admin" ON public.guss_conversations;
CREATE POLICY "guss_conversations_own_or_admin" ON public.guss_conversations
  FOR ALL USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.guss_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.guss_conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'model')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.guss_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "guss_messages_own_or_admin" ON public.guss_messages;
CREATE POLICY "guss_messages_own_or_admin" ON public.guss_messages
  FOR ALL USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.guss_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.guss_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  );

