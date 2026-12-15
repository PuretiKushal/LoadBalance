-- Test-only identity fixtures; no production data or credentials.
INSERT INTO auth.users (id) VALUES
  ('10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000003');

INSERT INTO public.departments (id, name, access_code)
VALUES ('10000000-0000-0000-0000-000000000001', 'Integration Test Department', 'TEST-ONLY');

INSERT INTO public.profiles (id, email, full_name, role, department_id)
VALUES
  ('10000000-0000-0000-0000-000000000002', 'hod@test.invalid', 'Test HOD', 'hod',
   '10000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000003', 'faculty@test.invalid', 'Test Faculty', 'faculty',
   '10000000-0000-0000-0000-000000000001');

UPDATE public.departments
SET hod_id = '10000000-0000-0000-0000-000000000002'
WHERE id = '10000000-0000-0000-0000-000000000001';

GRANT USAGE ON SCHEMA public, private TO authenticated;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

INSERT INTO public.plan_versions (id, department_id, version_number, status)
VALUES
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 1, 'published');

INSERT INTO public.plan_versions (id, department_id, version_number, status, based_on_version_id)
VALUES
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 2, 'proposed',
   '20000000-0000-0000-0000-000000000001');

INSERT INTO public.requests (id, requester_id, type, subject, body, status)
VALUES
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003',
   'leave', 'Approval fixture', 'Integration test request', 'simulated'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003',
   'leave', 'Rollback fixture', 'Integration test request', 'pending');

INSERT INTO public.simulations (id, request_id, base_version_id, proposed_version_id, status)
VALUES
  ('40000000-0000-0000-0000-000000000001',
   '30000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000002',
   'valid');

-- Rejection fixture will be based on version 2 after the approval test.
INSERT INTO public.plan_versions (id, department_id, version_number, status, based_on_version_id)
VALUES
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 3, 'proposed',
   '20000000-0000-0000-0000-000000000002'),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 4, 'proposed',
   '20000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 5, 'proposed',
   '20000000-0000-0000-0000-000000000002');

INSERT INTO public.simulations (id, base_version_id, proposed_version_id, status)
VALUES
  ('40000000-0000-0000-0000-000000000002',
   '20000000-0000-0000-0000-000000000002',
   '20000000-0000-0000-0000-000000000003',
   'exception_required'),
  ('40000000-0000-0000-0000-000000000003',
   '20000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000004',
   'valid'),
  ('40000000-0000-0000-0000-000000000004',
   '20000000-0000-0000-0000-000000000002',
   '20000000-0000-0000-0000-000000000005',
   'valid');

UPDATE public.simulations
SET request_id = '30000000-0000-0000-0000-000000000002'
WHERE id = '40000000-0000-0000-0000-000000000004';
