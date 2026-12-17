-- Generada por migracion.mjs. No editar a mano.
alter table voto.pase add column if not exists qr text unique not null default replace(gen_random_uuid()::text,'-','');
