/*
# Tighten SmartAttend AI admin data permissions

1. Modified tables
- `profiles`: remove all anonymous access and keep authenticated profile reads only.
- `students`: remove anonymous access and prevent clients from writing ownership and audit timestamps.
- `attendance_records`: remove anonymous access and prevent clients from writing ownership and audit timestamps.

2. Security changes
- Revoke all table privileges from `anon`.
- Revoke public and anonymous execution of the admin authorization helper.
- Replace broad student and attendance write grants with column-limited grants.
- Keep all existing RLS policies and owner checks in place.

3. Important notes
- No rows are deleted or changed.
- The browser can only write user-entered student fields and attendance fields.
- Ownership continues to come from the authenticated session default.
*/

REVOKE ALL ON public.profiles FROM anon;
REVOKE ALL ON public.students FROM anon;
REVOKE ALL ON public.attendance_records FROM anon;

REVOKE ALL ON public.profiles FROM authenticated;
GRANT SELECT ON public.profiles TO authenticated;

REVOKE ALL ON public.students FROM authenticated;
GRANT SELECT ON public.students TO authenticated;
GRANT INSERT (student_id, first_name, last_name, email, class_name, section) ON public.students TO authenticated;
GRANT UPDATE (student_id, first_name, last_name, email, class_name, section) ON public.students TO authenticated;
GRANT DELETE ON public.students TO authenticated;

REVOKE ALL ON public.attendance_records FROM authenticated;
GRANT SELECT ON public.attendance_records TO authenticated;
GRANT INSERT (student_id, status, marked_at, verification_method) ON public.attendance_records TO authenticated;
GRANT UPDATE (student_id, status, marked_at, verification_method) ON public.attendance_records TO authenticated;
GRANT DELETE ON public.attendance_records TO authenticated;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
