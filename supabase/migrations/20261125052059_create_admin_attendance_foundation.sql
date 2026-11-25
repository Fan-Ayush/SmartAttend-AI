/*
# Create the SmartAttend AI admin foundation

1. New Tables
- `profiles`: one protected profile per authenticated account, with optional display name and a server-controlled role.
- `students`: student records owned by the signed-in admin account.
- `attendance_records`: attendance rows owned by the signed-in admin account and linked to a student.

2. Columns
- `profiles.id`: matches the Supabase Auth user id.
- `profiles.email`: account email copied from Auth.
- `profiles.display_name`: optional account display name.
- `profiles.role`: server-created role used for authorization.
- `students.user_id`: owner, filled from the authenticated session by default.
- `students.student_id`, `first_name`, `last_name`, `email`, `class_name`, `section`: real student fields supplied by the admin later.
- `attendance_records.user_id`: owner, filled from the authenticated session by default.
- `attendance_records.student_id`, `status`, `marked_at`, `verification_method`: real attendance fields supplied by the backend later.

3. Security
- RLS is enabled on every new table.
- Profiles are readable only by the matching authenticated account.
- Student and attendance data is readable and writable only by its owning admin account.
- Role and ownership columns are not client-writable.
- An authorization helper checks the caller's server-created profile role.

4. Important notes
- No sample accounts, students, or attendance rows are inserted.
- New sign-ups receive an admin profile for the initial local admin setup. In a production deployment, restrict account creation or promote roles through a trusted server workflow.
- The account profile is created automatically when Supabase Auth creates a user.
*/

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  display_name text,
  role text NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'student')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  student_id text NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL,
  email text,
  class_name text,
  section text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  marked_at timestamptz NOT NULL DEFAULT now(),
  verification_method text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS students_user_id_idx ON public.students(user_id);
CREATE INDEX IF NOT EXISTS attendance_records_user_id_idx ON public.attendance_records(user_id);
CREATE INDEX IF NOT EXISTS attendance_records_student_id_idx ON public.attendance_records(student_id);

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (new.id, new.email, NULLIF(new.raw_user_meta_data ->> 'display_name', ''))
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.students TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance_records TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM anon;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM authenticated;

DROP POLICY IF EXISTS "Admins can view own profile" ON public.profiles;
CREATE POLICY "Admins can view own profile" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id AND role = 'admin');

DROP POLICY IF EXISTS "Admins can view own students" ON public.students;
CREATE POLICY "Admins can view own students" ON public.students
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id AND public.is_admin());

DROP POLICY IF EXISTS "Admins can create own students" ON public.students;
CREATE POLICY "Admins can create own students" ON public.students
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.is_admin());

DROP POLICY IF EXISTS "Admins can update own students" ON public.students;
CREATE POLICY "Admins can update own students" ON public.students
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id AND public.is_admin())
  WITH CHECK (auth.uid() = user_id AND public.is_admin());

DROP POLICY IF EXISTS "Admins can delete own students" ON public.students;
CREATE POLICY "Admins can delete own students" ON public.students
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id AND public.is_admin());

DROP POLICY IF EXISTS "Admins can view own attendance" ON public.attendance_records;
CREATE POLICY "Admins can view own attendance" ON public.attendance_records
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id AND public.is_admin());

DROP POLICY IF EXISTS "Admins can create own attendance" ON public.attendance_records;
CREATE POLICY "Admins can create own attendance" ON public.attendance_records
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND public.is_admin()
    AND EXISTS (SELECT 1 FROM public.students WHERE students.id = attendance_records.student_id AND students.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Admins can update own attendance" ON public.attendance_records;
CREATE POLICY "Admins can update own attendance" ON public.attendance_records
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id AND public.is_admin())
  WITH CHECK (auth.uid() = user_id AND public.is_admin());

DROP POLICY IF EXISTS "Admins can delete own attendance" ON public.attendance_records;
CREATE POLICY "Admins can delete own attendance" ON public.attendance_records
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id AND public.is_admin());
