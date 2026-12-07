-- PAP: the files a paper of each track must come with (EVT phase 6: «فایل مقاله به تفکیک محور»)
-- formats/maxMb restrict the manuscript itself; extras are further files (copyright form, cover letter, …)
ALTER TABLE paper_tracks
  ADD COLUMN file_rules jsonb NOT NULL DEFAULT '{"formats":["pdf","docx"],"maxMb":null,"extras":[]}'::jsonb;

-- the extra files sent with each version, by the key of their rule
ALTER TABLE paper_versions
  ADD COLUMN extra_files jsonb NOT NULL DEFAULT '{}'::jsonb;
