ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'pending'
  CHECK (approval_status IN ('pending', 'approved', 'rejected'));

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS branch text,
  ADD COLUMN IF NOT EXISTS phone text;

CREATE TABLE IF NOT EXISTS public.account_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  requested_role text NOT NULL CHECK (requested_role IN ('admin', 'student')),
  full_name text,
  branch text,
  phone text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  owner_notified_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS account_requests_status_created_idx
  ON public.account_requests(status, created_at);

UPDATE public.profiles
SET role = 'admin', approval_status = 'approved'
WHERE lower(email) = 'smartattendai1006@gmail.com';

INSERT INTO public.account_requests (user_id, email, requested_role, full_name, branch, phone)
SELECT
  p.id,
  p.email,
  p.role,
  COALESCE(
    NULLIF(p.display_name, ''),
    NULLIF(concat_ws(' ', s.first_name, s.last_name), ''),
    'Existing account'
  ),
  s.branch,
  s.phone
FROM public.profiles AS p
LEFT JOIN public.students AS s ON s.auth_user_id = p.id
WHERE lower(p.email) <> 'smartattendai1006@gmail.com'
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
      AND approval_status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND lower(email) = 'smartattendai1006@gmail.com'
      AND role = 'admin'
      AND approval_status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  requested_role text;
  requested_name text;
  is_owner_account boolean;
BEGIN
  is_owner_account := lower(new.email) = 'smartattendai1006@gmail.com';
  requested_role := CASE
    WHEN NOT is_owner_account AND new.raw_user_meta_data ->> 'requested_role' = 'student' THEN 'student'
    ELSE 'admin'
  END;
  requested_name := NULLIF(trim(new.raw_user_meta_data ->> 'full_name'), '');

  INSERT INTO public.profiles (id, email, display_name, role, approval_status)
  VALUES (
    new.id,
    new.email,
    requested_name,
    requested_role,
    CASE WHEN is_owner_account THEN 'approved' ELSE 'pending' END
  )
  ON CONFLICT (id) DO NOTHING;

  IF NOT is_owner_account THEN
    INSERT INTO public.account_requests (user_id, email, requested_role, full_name, branch, phone)
    VALUES (
      new.id,
      new.email,
      requested_role,
      requested_name,
      NULLIF(trim(new.raw_user_meta_data ->> 'branch'), ''),
      NULLIF(trim(new.raw_user_meta_data ->> 'phone'), '')
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN new;
END;
$$;

DROP POLICY IF EXISTS "Admins can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Students can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Students can view own record" ON public.students;
CREATE POLICY "Students can view own record" ON public.students
  FOR SELECT TO authenticated
  USING (
    auth_user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'student'
        AND profiles.approval_status = 'approved'
    )
  );

DROP POLICY IF EXISTS "Students can view own attendance" ON public.attendance_records;
CREATE POLICY "Students can view own attendance" ON public.attendance_records
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.students
      JOIN public.profiles ON profiles.id = auth.uid()
      WHERE students.id = attendance_records.student_id
        AND students.auth_user_id = auth.uid()
        AND profiles.role = 'student'
        AND profiles.approval_status = 'approved'
    )
  );

ALTER TABLE public.account_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_requests FROM anon, authenticated;
GRANT SELECT ON public.account_requests TO authenticated;

DROP POLICY IF EXISTS "Owner can view account requests" ON public.account_requests;
CREATE POLICY "Owner can view account requests" ON public.account_requests
  FOR SELECT TO authenticated
  USING (public.is_owner());

REVOKE EXECUTE ON FUNCTION public.is_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_owner() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.review_account_request(
  p_request_id uuid,
  p_decision text,
  p_reviewer_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  request_row public.account_requests%ROWTYPE;
  first_name text;
  last_name text;
BEGIN
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid account decision';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = p_reviewer_id
      AND lower(email) = 'smartattendai1006@gmail.com'
  ) THEN
    RAISE EXCEPTION 'Only the account owner can review applications';
  END IF;

  SELECT * INTO request_row
  FROM public.account_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND OR request_row.status <> 'pending' THEN
    RAISE EXCEPTION 'This account request is no longer pending';
  END IF;

  IF p_decision = 'approved' AND NOT EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = request_row.user_id
      AND email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'The applicant must verify their email before approval';
  END IF;

  IF p_decision = 'approved' THEN
    UPDATE public.profiles
    SET role = request_row.requested_role,
        approval_status = 'approved'
    WHERE id = request_row.user_id;

    IF request_row.requested_role = 'student' THEN
      first_name := COALESCE(NULLIF(split_part(trim(request_row.full_name), ' ', 1), ''), 'Student');
      last_name := trim(substr(trim(request_row.full_name), length(first_name) + 1));

      INSERT INTO public.students (
        user_id, student_id, first_name, last_name, email, branch, phone, auth_user_id
      )
      VALUES (
        p_reviewer_id,
        'STU-' || upper(substr(replace(request_row.user_id::text, '-', ''), 1, 8)),
        first_name,
        last_name,
        request_row.email,
        request_row.branch,
        request_row.phone,
        request_row.user_id
      )
      ON CONFLICT (auth_user_id) DO UPDATE
      SET first_name = EXCLUDED.first_name,
          last_name = EXCLUDED.last_name,
          email = EXCLUDED.email,
          branch = EXCLUDED.branch,
          phone = EXCLUDED.phone,
          auth_user_id = EXCLUDED.auth_user_id;
    END IF;
  ELSE
    UPDATE public.profiles
    SET approval_status = 'rejected'
    WHERE id = request_row.user_id;
  END IF;

  UPDATE public.account_requests
  SET status = p_decision,
      reviewed_by = p_reviewer_id,
      reviewed_at = now()
  WHERE id = p_request_id;
END;
$$;

REVOKE ALL ON FUNCTION public.review_account_request(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_account_request(uuid, text, uuid) TO service_role;
