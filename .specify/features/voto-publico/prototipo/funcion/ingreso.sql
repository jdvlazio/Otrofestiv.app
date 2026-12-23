-- Ingreso propio de voto_servidor. PREPARADO, NO APLICADO. La contraseña se pone aparte y nunca se guarda en el repositorio:
--   alter role voto_servidor password '…';
-- Antes de aplicarlo en la base de la app: revisar qué alcanza por PUBLIC (en Supabase, el esquema net).
alter role voto_servidor with login connection limit 15;
alter role voto_servidor set statement_timeout = '8s';
alter role voto_servidor set lock_timeout = '5s';
alter role voto_servidor set idle_in_transaction_session_timeout = '10s';
