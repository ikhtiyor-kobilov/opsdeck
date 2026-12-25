import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { guardedRequest, isBlockedAddress } from "@/lib/ops/net-guard";

describe("outbound guard", () => {
  it("refuses a setting it cannot read instead of leaving the network open", async () => {
    for (const wrong of ["10.0.0.0/33", "10.0.0.0/x", "internal", "10.0.0.0/8,nope"]) {
      vi.resetModules();
      vi.stubEnv("OUTBOUND_BLOCKED_NETWORKS", wrong);
      const guard = await import("./net-guard");
      expect(() => guard.loadBlockedNetworks(), wrong).toThrow("is not a network");
    }
    vi.resetModules();
    vi.stubEnv("OUTBOUND_BLOCKED_NETWORKS", "10.20.0.0/16, 2001:db8::/32,192.168.7.1");
    const guard = await import("./net-guard");
    expect(["10.20.3.4", "2001:db8::5", "192.168.7.1"].every(guard.isBlockedAddress)).toBe(true);
    expect(guard.isBlockedAddress("10.21.0.1")).toBe(false);
    vi.unstubAllEnvs();
  });

  it("closes the metadata service and loopback in every spelling", () => {
    const closed = ["169.254.169.254", "::ffff:169.254.169.254", "::ffff:a9fe:a9fe", "0:0:0:0:0:ffff:a9fe:a9fe", "0:0:0:0:0:FFFF:169.254.169.254", "64:ff9b::a9fe:a9fe", "[fe80::1%eth0]", "127.0.0.1", "127.9.9.9", "::1", "0:0:0:0:0:0:0:1", "::ffff:127.0.0.1", "0.0.0.0", "::", "100.100.100.200", "fd00:ec2::254"];
    expect(closed.filter((address) => !isBlockedAddress(address))).toEqual([]);
  });

  it("leaves internal and public networks open", () => {
    expect(["10.0.0.5", "192.168.1.1", "172.16.0.9", "1.1.1.1", "2606:4700::1111", "fd12:3456::1"].filter(isBlockedAddress)).toEqual([]);
  });

  it("never opens a connection to a closed address, by number or by name", async () => {
    let calls = 0;
    const server = createServer((_, response) => {
      calls++;
      response.end();
    }).listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    const post = (url: string) => guardedRequest(url, { method: "POST", headers: {}, body: "{}", signal: AbortSignal.timeout(2000) });
    for (const host of ["127.0.0.1", "[::1]", "localhost"]) await expect(post(`http://${host}:${port}/`), host).rejects.toThrow("This address is not allowed");
    await expect(post("file:///etc/passwd")).rejects.toThrow("Must be an http(s) link");
    expect(calls).toBe(0);
    server.close();
  });
});
