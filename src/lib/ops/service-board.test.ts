import { describe, expect, it } from "vitest";
import { serviceTiles } from "./service-board";

const service = (over = {}) => ({ id: 1, name: "Core DB", slug: "core-db", status: "operational" as const, ...over });
const alert = (over = {}) => ({ id: 10, title: "Disk full", severity: "warning" as const, status: "firing" as const, serviceId: 1, source: "zabbix", ...over });

describe("serviceTiles", () => {
  it("leaves a healthy service dark", () => {
    expect(serviceTiles([service()], [])[0]).toMatchObject({ lamp: "off", flash: false, href: "/services/core-db" });
  });
  it("flashes while anything is unacknowledged, even next to a worse acknowledged alert", () => {
    const [tile] = serviceTiles([service()], [alert({ id: 1, severity: "critical", status: "acknowledged" }), alert({ id: 2 })]);
    expect(tile).toMatchObject({ lamp: "warning", flash: true, count: 2, href: "/alerts?focus=2" });
  });
  it("is steady once acknowledged and blue when suppressed by a change", () => {
    expect(serviceTiles([service()], [alert({ status: "acknowledged", severity: "critical" })])[0]).toMatchObject({ lamp: "critical", flash: false });
    expect(serviceTiles([service()], [alert({ status: "suppressed", severity: "critical" })])[0]).toMatchObject({ lamp: "maintenance", flash: false });
  });
  it("shows a declared outage without any alert", () => {
    expect(serviceTiles([service({ status: "major_outage" })], [])[0]).toMatchObject({ lamp: "critical", flash: false, message: null });
  });
  it("groups alerts without a service by source", () => {
    const tiles = serviceTiles([], [alert({ serviceId: null, source: "grafana" }), alert({ id: 11, serviceId: null, source: "grafana" }), alert({ id: 12, serviceId: 99 })]);
    expect(tiles.map((tile) => [tile.title, tile.count])).toEqual([["grafana", 2], ["zabbix", 1]]);
  });
});
