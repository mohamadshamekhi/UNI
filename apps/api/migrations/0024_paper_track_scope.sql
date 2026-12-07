-- «مدیر محور»: a role may be assigned on one paper track; its paper permissions then hold for that track only
ALTER TABLE role_assignments DROP CONSTRAINT role_assignments_scope_type_check;
ALTER TABLE role_assignments
  ADD CONSTRAINT role_assignments_scope_type_check CHECK (scope_type IN ('tenant', 'unit', 'unit_tree', 'case', 'paper_track'));
