-- Runs once when the Postgres volume is first created.
-- Creates a separate database for the API integration tests.
-- PostGIS itself is enabled by the Prisma migrations.
CREATE DATABASE estatehub_test;
