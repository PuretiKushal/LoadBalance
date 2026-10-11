-- Adds a proper structured "year" field (I/II/III/IV) to sections, instead
-- of it only being implied inside the free-text section name.
alter table sections add column if not exists year smallint not null default 1 check (year between 1 and 4);
