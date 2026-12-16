-- Learning-platform identity: students are plain users.
-- Login is email + password only — no matric/candidate numbers, no staff IDs,
-- no department (module) membership, and no student profile table
-- (level / programme / admission year lived there).

ALTER TABLE "users" DROP COLUMN "candidate_code";
ALTER TABLE "users" DROP COLUMN "staff_id";
ALTER TABLE "users" DROP COLUMN "module_id";

DROP TABLE "student_profiles";

ALTER TABLE "incidents" DROP COLUMN "candidate_code";
