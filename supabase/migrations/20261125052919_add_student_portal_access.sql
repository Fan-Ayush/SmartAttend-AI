/*
# Add the SmartAttend AI student portal

1. Modified tables
- `students`: add an optional `auth_user_id` that links one registered student to one Supabase Auth account.
- `profiles`: keep the existing role field and allow students to read only their own profile.
- `attendance_records`: allow a linked student to read only their own attendance rows.

2. Authentication behavior
- A newly created account whose email matches a registered student becomes a student account and is linked automatically.
- Other newly created accounts keep the existing admin setup behavior.
- No student or attendance rows are inserted by this migration.

3. Security
- Students can read only their own linked student record.
- Students can read only attendance rows linked to their own student record.
- Students cannot insert, update, or delete student or attendance data.
- Admin ownership rules remain unchanged.

4. Important notes
- A student must already be registered by an admin with the same email address before creating the student login.
- Student access is enforced by RLS and is not based only on hiding admin navigation.
*/

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS students_auth_user_id_idx ON public.students(auth_user_id);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  matched_student_id uuid;
  matched_admin_id uuid;
BEGIN
  SELECT id, user_id
  INTO matched_student_id, matched_admin_id
  FROM public.students
  WHERE lower(email) = lower(new.email)
    AND auth_user_id IS NULL
  LIMIT 1;

  IF matched_student_id IS NOT NULL THEN
    INSERT INTO public.profiles (id, email, role)
    VALUES (new.id, new.email, 'student')
    ON CONFLICT (id) DO NOTHING;

    UPDATE public.students
    SET auth_user_id = new.id
    WHERE id = matched_student_id
      AND user_id = matched_admin_id
      AND auth_user_id IS NULL;
  ELSE
    INSERT INTO public.profiles (id, email, display_name, role)
    VALUES (new.id, new.email, NULLIF(new.raw_user_meta_data ->> 'display_name', ''), 'admin')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  RETURN new;
END;
$$;

GRANT SELECT ON public.students TO authenticated;
GRANT SELECT ON public.attendance_records TO authenticated;
GRANT SELECT ON public.profiles TO authenticated;

DROP POLICY IF EXISTS "Students can view own profile" ON public.profiles;
CREATE POLICY "Students can view own profile" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id AND role = 'student');

DROP POLICY IF EXISTS "Students can view own record" ON public.students;
CREATE POLICY "Students can view own record" ON public.students
  FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid());

DROP POLICY IF EXISTS "Students can view own attendance" ON public.attendance_records;
CREATE POLICY "Students can view own attendance" ON public.attendance_records
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.students
      WHERE students.id = attendance_records.student_id
        AND students.auth_user_id = auth.uid()
    )
  );
