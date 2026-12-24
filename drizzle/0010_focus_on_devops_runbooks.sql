-- The console becomes a runbook deck for DevOps, SRE and system administrators.
-- Duty rota, shift logbook, handovers, patrol rounds, racks, assets, sites and
-- vendors leave the product. Nothing is thrown away: their tables move to the
-- "retired" schema, which the application never reads. Once the data is no longer
-- needed, the owner of the database removes it with: DROP SCHEMA "retired" CASCADE;
CREATE SCHEMA IF NOT EXISTS "retired";--> statement-breakpoint

-- Links from records that stay to records that go.
CREATE TABLE "retired"."task_links" AS SELECT "id" AS "task_id", "ref", "kind", "asset_id", "vendor_id" FROM "tasks" WHERE "asset_id" IS NOT NULL OR "vendor_id" IS NOT NULL OR "kind" IN ('rma', 'delivery', 'vendor_visit');--> statement-breakpoint
CREATE TABLE "retired"."alert_links" AS SELECT "id" AS "alert_id", "asset_id" FROM "alerts" WHERE "asset_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE "retired"."change_links" AS SELECT "id" AS "change_id", "ref", "site_id" FROM "changes" WHERE "site_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "alerts" DROP CONSTRAINT "alerts_asset_id_assets_id_fk";--> statement-breakpoint
ALTER TABLE "changes" DROP CONSTRAINT "changes_site_id_sites_id_fk";--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_asset_id_assets_id_fk";--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_vendor_id_vendors_id_fk";--> statement-breakpoint
ALTER TABLE "alerts" DROP COLUMN "asset_id";--> statement-breakpoint
ALTER TABLE "changes" DROP COLUMN "site_id";--> statement-breakpoint
ALTER TABLE "tasks" DROP COLUMN "asset_id";--> statement-breakpoint
ALTER TABLE "tasks" DROP COLUMN "vendor_id";--> statement-breakpoint

ALTER TABLE "oncall_shifts" SET SCHEMA "retired";--> statement-breakpoint
ALTER TABLE "shift_log_entries" SET SCHEMA "retired";--> statement-breakpoint
ALTER TABLE "shift_handovers" SET SCHEMA "retired";--> statement-breakpoint
ALTER TABLE "checklist_runs" SET SCHEMA "retired";--> statement-breakpoint
ALTER TABLE "checklist_templates" SET SCHEMA "retired";--> statement-breakpoint
ALTER TABLE "assets" SET SCHEMA "retired";--> statement-breakpoint
ALTER TABLE "racks" SET SCHEMA "retired";--> statement-breakpoint
ALTER TABLE "sites" SET SCHEMA "retired";--> statement-breakpoint
ALTER TABLE "vendors" SET SCHEMA "retired";--> statement-breakpoint
ALTER TYPE "public"."asset_status" SET SCHEMA "retired";--> statement-breakpoint
ALTER TYPE "public"."checklist_run_status" SET SCHEMA "retired";--> statement-breakpoint
ALTER TYPE "public"."handover_status" SET SCHEMA "retired";--> statement-breakpoint

-- Audit entries and notifications about the retired records.
CREATE TABLE "retired"."activity_log" AS SELECT * FROM "activity_log" WHERE "entity" IN ('round', 'logbook', 'handover', 'oncall', 'asset', 'rack', 'site', 'vendor');--> statement-breakpoint
DELETE FROM "activity_log" WHERE "entity" IN ('round', 'logbook', 'handover', 'oncall', 'asset', 'rack', 'site', 'vendor');--> statement-breakpoint
CREATE TABLE "retired"."notifications" AS SELECT * FROM "notifications" WHERE "href" ~ '^/(rounds|logbook|handover|oncall|assets|racks|vendors)([/?]|$)';--> statement-breakpoint
DELETE FROM "notifications" WHERE "href" ~ '^/(rounds|logbook|handover|oncall|assets|racks|vendors)([/?]|$)';--> statement-breakpoint
UPDATE "alerts" SET "status" = 'resolved', "resolved_at" = now() WHERE "source" = 'rounds' AND "status" <> 'resolved';--> statement-breakpoint

-- Permissions of the retired modules.
CREATE TABLE "retired"."role_permissions" AS SELECT * FROM "role_permissions" WHERE "permission_key" IN ('oncall:manage', 'logbook:write', 'handover:manage', 'rounds:execute', 'rounds:manage', 'asset:manage');--> statement-breakpoint
DELETE FROM "role_permissions" WHERE "permission_key" IN ('oncall:manage', 'logbook:write', 'handover:manage', 'rounds:execute', 'rounds:manage', 'asset:manage');--> statement-breakpoint
DELETE FROM "permissions" WHERE "key" IN ('oncall:manage', 'logbook:write', 'handover:manage', 'rounds:execute', 'rounds:manage', 'asset:manage');--> statement-breakpoint
UPDATE "permissions" SET "category" = 'operations' WHERE "category" = 'duty';--> statement-breakpoint
UPDATE "roles" SET "name" = CASE "key" WHEN 'editor' THEN 'Lead engineer' ELSE 'Engineer' END WHERE "is_system" AND "key" IN ('editor', 'operator');--> statement-breakpoint

-- There is no rota to page any more: those steps now reach every engineer.
UPDATE "escalation_policies" SET "steps" = (
	SELECT jsonb_agg(CASE WHEN step.value ->> 'target' LIKE 'oncall:%' THEN jsonb_set(step.value, '{target}', '"role:operator"') ELSE step.value END ORDER BY step.position)
	FROM jsonb_array_elements("steps") WITH ORDINALITY AS step(value, position)
) WHERE "steps" @? '$[*].target ? (@ starts with "oncall:")';--> statement-breakpoint
UPDATE "webhooks" SET "events" = array_remove("events", 'handover.created'), "active" = "active" AND "events" <> ARRAY['handover.created'] WHERE 'handover.created' = ANY("events");--> statement-breakpoint
UPDATE "settings" SET "value" = "value" #- '{telegram,alertOnOncall}' WHERE "key" = 'app';--> statement-breakpoint
UPDATE "tasks" SET "kind" = 'task' WHERE "kind" IN ('rma', 'delivery', 'vendor_visit');--> statement-breakpoint

ALTER TABLE "runbooks" ADD COLUMN "track" text;--> statement-breakpoint
CREATE INDEX "runbooks_track_idx" ON "runbooks" USING btree ("track");
