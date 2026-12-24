-- Incident follow-ups become ordinary tasks, so they show up on the task board.
-- The old "owner" was free text; it is linked to an account when the name matches one.
INSERT INTO "tasks" ("id", "ref", "title", "description", "kind", "status", "priority", "assignee_id", "due_at", "incident_id", "created_at", "updated_at")
SELECT moved."new_id", 'TSK-' || (1000 + moved."new_id"), moved."title",
	CASE WHEN moved."owner" IS NOT NULL AND moved."assignee" IS NULL THEN moved."owner" END,
	'followup',
	(CASE WHEN moved."done" THEN 'done' ELSE 'todo' END)::"task_status",
	CASE moved."priority" WHEN 'high' THEN 'p2' WHEN 'low' THEN 'p4' ELSE 'p3' END,
	moved."assignee", moved."due_date", moved."incident_id", moved."created_at", moved."created_at"
FROM (
	SELECT nextval(pg_get_serial_sequence('tasks', 'id'))::int AS "new_id", item.*,
		(SELECT u."id" FROM "users" u WHERE lower(u."name") = lower(trim(item."owner")) ORDER BY u."id" LIMIT 1) AS "assignee"
	FROM (SELECT * FROM "action_items" ORDER BY "id") item
) moved;--> statement-breakpoint
DROP TABLE "action_items" CASCADE;
