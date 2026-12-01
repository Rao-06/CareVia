-- Carevia: one-time database setup. Run as the PostgreSQL superuser (postgres),
-- connected to the default "postgres" database:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U postgres -d postgres -f db/00-create-database.sql
--
-- Replace CHANGE_ME with your own strong password first, and put the same
-- password in backend/.env (DATABASE_URL). Do not commit the real password.

CREATE ROLE carevia_app WITH LOGIN PASSWORD 'CHANGE_ME';
CREATE DATABASE carevia OWNER carevia_app ENCODING 'UTF8';
