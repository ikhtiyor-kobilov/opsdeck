/* Closed lists shared by the API validation and the forms. No server imports here. */

/** Who a runbook is written for. A runbook without a track belongs to everybody. */
export const TRACKS = ["devops", "sre", "sysadmin"] as const;
export type Track = (typeof TRACKS)[number];
export const SEVERITIES = ["critical", "warning", "info"] as const;
export const TASK_KINDS = ["task", "followup", "automation", "maintenance"] as const;
export const TASK_STATUSES = ["todo", "in_progress", "blocked", "done"] as const;
export const TASK_PRIORITIES = ["p1", "p2", "p3", "p4"] as const;
export const CHANGE_KINDS = ["standard", "normal", "emergency"] as const;
export const CHANGE_RISKS = ["low", "medium", "high"] as const;
export const INTEGRATION_KINDS = ["alertmanager", "grafana", "zabbix", "generic"] as const;
