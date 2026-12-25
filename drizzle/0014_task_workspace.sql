-- The console becomes a workspace for tasks, reminders, runbooks, documents, notes,
-- tables and files. Services, incidents, alerts, on-call, monitoring, SLOs, changes,
-- deployments, inventory and backup tracking leave the product. Nothing is thrown
-- away: their tables move to the "retired_ops" schema, which the application never
-- reads. Once the data is no longer needed, the owner of the database removes it
-- with: DROP SCHEMA "retired_ops" CASCADE;
CREATE SCHEMA IF NOT EXISTS "retired_ops";--> statement-breakpoint

-- Links from records that stay to records that go.
CREATE TABLE "retired_ops"."task_links" AS SELECT "id" AS "task_id", "ref", "service_id", "incident_id" FROM "tasks" WHERE "service_id" IS NOT NULL OR "incident_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE "retired_ops"."runbook_links" AS SELECT "id" AS "runbook_id", "slug", "service_id" FROM "runbooks" WHERE "service_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE "retired_ops"."run_links" AS SELECT "id" AS "run_id", "incident_id" FROM "runs" WHERE "incident_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE "retired_ops"."reminder_links" AS SELECT "id" AS "reminder_id", "incident_id" FROM "reminders" WHERE "incident_id" IS NOT NULL;--> statement-breakpoint
-- The service a runbook was written for stays findable as a tag.
UPDATE "runbooks" SET "tags" = array_append("runbooks"."tags", "services"."slug") FROM "services"
WHERE "services"."id" = "runbooks"."service_id" AND length("services"."slug") <= 24 AND cardinality("runbooks"."tags") < 10 AND NOT ("services"."slug" = ANY("runbooks"."tags"));--> statement-breakpoint

ALTER TABLE "reminders" DROP CONSTRAINT "reminders_incident_id_incidents_id_fk";--> statement-breakpoint
ALTER TABLE "runbooks" DROP CONSTRAINT "runbooks_service_id_services_id_fk";--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_service_id_services_id_fk";--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_incident_id_incidents_id_fk";--> statement-breakpoint
DROP INDEX "runbooks_service_idx";--> statement-breakpoint
ALTER TABLE "reminders" DROP COLUMN "incident_id";--> statement-breakpoint
ALTER TABLE "runbooks" DROP COLUMN "service_id";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "incident_id";--> statement-breakpoint
ALTER TABLE "tasks" DROP COLUMN "service_id";--> statement-breakpoint
ALTER TABLE "tasks" DROP COLUMN "incident_id";--> statement-breakpoint

ALTER TABLE "alert_integrations" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "alerts" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "assets" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "backup_jobs" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "backup_runs" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "changes" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "deployments" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "escalation_policies" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "incident_attachments" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "incident_links" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "incident_updates" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "incidents" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "monitor_checks" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "monitor_hours" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "monitors" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "on_call_overrides" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "on_call_schedules" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "postmortems" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "service_dependencies" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "services" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "slo_buckets" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TABLE "slos" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TYPE "public"."alert_severity" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TYPE "public"."alert_status" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TYPE "public"."change_risk" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TYPE "public"."change_status" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TYPE "public"."change_type" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TYPE "public"."incident_severity" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TYPE "public"."incident_status" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TYPE "public"."service_status" SET SCHEMA "retired_ops";--> statement-breakpoint
ALTER TYPE "public"."service_tier" SET SCHEMA "retired_ops";--> statement-breakpoint

-- The archive must not follow the live tables: deleting a user or a runbook leaves it as it was.
DO $$
DECLARE link record;
BEGIN
	FOR link IN SELECT "conrelid"::regclass AS "source", "conname" FROM "pg_constraint"
		WHERE "contype" = 'f' AND "connamespace" = 'retired_ops'::regnamespace
			AND "confrelid" IN (SELECT "oid" FROM "pg_class" WHERE "relnamespace" = 'public'::regnamespace)
	LOOP
		EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', link."source", link."conname");
	END LOOP;
END $$;--> statement-breakpoint

-- Audit entries and notifications about the retired records.
CREATE TABLE "retired_ops"."activity_log" AS SELECT * FROM "activity_log" WHERE "entity" IN ('incident', 'alert', 'change', 'service', 'integration', 'escalation', 'schedule', 'monitor', 'slo', 'deployment', 'asset', 'backup', 'postmortem');--> statement-breakpoint
DELETE FROM "activity_log" WHERE "entity" IN ('incident', 'alert', 'change', 'service', 'integration', 'escalation', 'schedule', 'monitor', 'slo', 'deployment', 'asset', 'backup', 'postmortem');--> statement-breakpoint
CREATE TABLE "retired_ops"."notifications" AS SELECT * FROM "notifications" WHERE "href" ~ '^(https?://[^/]+)?/(alerts|assets|backups|changes|deployments|incidents|monitors|oncall|reports|services|slos)([/?#]|$)';--> statement-breakpoint
DELETE FROM "notifications" WHERE "href" ~ '^(https?://[^/]+)?/(alerts|assets|backups|changes|deployments|incidents|monitors|oncall|reports|services|slos)([/?#]|$)';--> statement-breakpoint

-- Permissions of the retired modules.
CREATE TABLE "retired_ops"."role_permissions" AS SELECT * FROM "role_permissions" WHERE "permission_key" IN ('incident:command', 'incident:edit-core', 'alert:manage', 'alert:configure', 'change:request', 'change:approve', 'oncall:manage', 'oncall:override', 'monitor:manage', 'deployment:write', 'asset:write', 'backup:manage', 'postmortem:write');--> statement-breakpoint
DELETE FROM "role_permissions" WHERE "permission_key" IN ('incident:command', 'incident:edit-core', 'alert:manage', 'alert:configure', 'change:request', 'change:approve', 'oncall:manage', 'oncall:override', 'monitor:manage', 'deployment:write', 'asset:write', 'backup:manage', 'postmortem:write');--> statement-breakpoint
DELETE FROM "permissions" WHERE "key" IN ('incident:command', 'incident:edit-core', 'alert:manage', 'alert:configure', 'change:request', 'change:approve', 'oncall:manage', 'oncall:override', 'monitor:manage', 'deployment:write', 'asset:write', 'backup:manage', 'postmortem:write');--> statement-breakpoint

-- A webhook that listened to retired events only is kept, switched off.
CREATE TABLE "retired_ops"."webhook_events" AS SELECT "id" AS "webhook_id", "name", "events", "active" FROM "webhooks" WHERE NOT ("events" <@ ARRAY['runbook.published']);--> statement-breakpoint
UPDATE "webhooks" SET "active" = "active" AND 'runbook.published' = ANY("events"), "events" = CASE WHEN 'runbook.published' = ANY("events") THEN ARRAY['runbook.published'] ELSE ARRAY[]::text[] END WHERE NOT ("events" <@ ARRAY['runbook.published']);--> statement-breakpoint
CREATE TABLE "retired_ops"."settings" AS SELECT "key", "value" #- '{telegram,botToken}' #- '{telegram,webhookSecret}' AS "value", "updated_at" FROM "settings" WHERE "key" = 'app';--> statement-breakpoint
UPDATE "settings" SET "value" = "value" #- '{statusPagePublic}' #- '{slaSev1Minutes}' #- '{telegram,alertOnDeclare}' #- '{telegram,alertOnResolve}' #- '{telegram,alertOnEscalation}' #- '{telegram,defaultChatId}' #- '{sections,services}' #- '{sections,incidents}' #- '{sections,alerts}' #- '{sections,changes}' #- '{sections,reports}' #- '{sections,oncall}' #- '{sections,monitors}' #- '{sections,slos}' #- '{sections,deployments}' #- '{sections,assets}' #- '{sections,backups}' WHERE "key" = 'app';
