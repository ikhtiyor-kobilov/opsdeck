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

export const ENVIRONMENTS = ["production", "staging", "development"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];
export const MONITOR_KINDS = ["http", "tcp", "tls", "dns", "heartbeat"] as const;
export type MonitorKind = (typeof MONITOR_KINDS)[number];
/** `pending` until enough results are in to say anything. */
export type MonitorState = "pending" | "up" | "down";
export const ASSET_KINDS = ["server", "vm", "cluster", "database", "network", "storage", "domain", "license", "other"] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];
export const ASSET_STATUSES = ["active", "maintenance", "spare", "retired"] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];
export const DEPLOYMENT_STATUSES = ["in_progress", "succeeded", "failed", "rolled_back"] as const;
export type DeploymentStatus = (typeof DEPLOYMENT_STATUSES)[number];
/** Worst first; `waiting` means nothing has reported yet. */
export type BackupHealth = "failed" | "overdue" | "untested" | "waiting" | "ok";
export const SLO_WINDOWS = [7, 30, 90] as const;

/** Names of the console's own alert sources. Other sources are named by whoever connected them. */
export const OWN_SOURCES = ["monitor", "certificate", "slo", "backup"] as const;
export type OwnSource = (typeof OWN_SOURCES)[number];
