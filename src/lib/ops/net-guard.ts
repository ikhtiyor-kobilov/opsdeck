import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

/**
 * Where the server may connect to on somebody's behalf. Webhooks may lead
 * to internal hosts, so private networks stay open. What is closed is what only an
 * attacker would want: the metadata service of a cloud, which hands out
 * credentials, and the loopback of this very container.
 *
 * The address is checked at the moment of connecting, after DNS has answered,
 * and the connection goes to that same address. Checking the name first and
 * connecting later would let a hostile DNS server answer twice differently.
 */

const ALWAYS: [string, number][] = [
  ["169.254.0.0", 16],
  ["0.0.0.0", 8],
  ["224.0.0.0", 4],
  ["255.255.255.255", 32],
  // Alibaba and Azure keep their metadata outside the link-local range.
  ["100.100.100.200", 32],
  ["168.63.129.16", 32],
  ["fe80::", 10],
  ["ff00::", 8],
  ["fd00:ec2::254", 128],
  ["::", 128],
];
const LOOPBACK: [string, number][] = [
  ["127.0.0.0", 8],
  ["::1", 128],
];

function buildList(): BlockList {
  const list = new BlockList();
  const add = (address: string, prefix: number) => list.addSubnet(address, prefix, isIP(address) === 6 ? "ipv6" : "ipv4");
  for (const [address, prefix] of ALWAYS) add(address, prefix);
  if (process.env.OUTBOUND_ALLOW_LOOPBACK !== "true") for (const [address, prefix] of LOOPBACK) add(address, prefix);
  for (const entry of (process.env.OUTBOUND_BLOCKED_NETWORKS ?? "").split(",").map((part) => part.trim()).filter(Boolean)) {
    const [address = "", prefix] = entry.split("/");
    const version = isIP(address);
    const bits = prefix === undefined ? (version === 6 ? 128 : 32) : Number(prefix);
    // A typing error must not leave a network open that somebody believes is closed.
    if (!version || !Number.isInteger(bits) || bits < 0 || bits > (version === 6 ? 128 : 32)) throw new Error(`OUTBOUND_BLOCKED_NETWORKS: "${entry}" is not a network`);
    add(address, bits);
  }
  return list;
}

let blocked: BlockList | undefined;

/** An IPv4 address in IPv6 clothes ("::ffff:a9fe:a9fe", NAT64) → the IPv4 address. */
function embeddedV4(address: string): string | null {
  const match = /^(?:::ffff:|64:ff9b::)(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/i.exec(address);
  if (!match) return null;
  if (match[1]) return match[1];
  const [high, low] = [parseInt(match[2]!, 16), parseInt(match[3]!, 16)];
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
}

/** "0:0:0:0:0:ffff:a9fe:a9fe" and "::ffff:169.254.169.254" are one address. The URL parser knows the short form. */
const shortForm = (address: string) => (isIP(address) === 6 ? new URL(`http://[${address}]`).hostname.slice(1, -1) : address);

/** Called at start-up, where a wrong setting is seen, and not at the first check. */
export const loadBlockedNetworks = () => void (blocked ??= buildList());

export function isBlockedAddress(address: string): boolean {
  blocked ??= buildList();
  const plain = shortForm(address.replace(/^\[|\]$/g, "").replace(/%.*$/, ""));
  const v4 = embeddedV4(plain);
  if (v4) return blocked.check(v4, "ipv4");
  const version = isIP(plain);
  return version === 0 ? false : blocked.check(plain, version === 6 ? "ipv6" : "ipv4");
}

class BlockedAddressError extends Error {
  constructor() {
    super("This address is not allowed");
  }
}

type LookupCallback = (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/** Drop-in for the `lookup` option of net, tls and http. */
function guardedLookup(hostname: string, options: LookupOptions, callback: LookupCallback) {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    const allowed = addresses.filter(({ address }) => !isBlockedAddress(address));
    if (allowed.length === 0) return callback(new BlockedAddressError(), "", 0);
    if (options.all) callback(null, allowed);
    else callback(null, allowed[0]!.address, allowed[0]!.family);
  });
}

/** An address written as a number never goes through `lookup`, so it is checked by hand. */
function assertAllowedHost(host: string) {
  if (isBlockedAddress(host)) throw new BlockedAddressError();
}

/** One request without following redirects: a redirect could lead where the first address may not. */
export function guardedRequest(address: string, options: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }): Promise<{ status: number }> {
  const url = new URL(address);
  if (url.protocol !== "http:" && url.protocol !== "https:") return Promise.reject(new Error("Must be an http(s) link"));
  try {
    assertAllowedHost(url.hostname);
  } catch (error) {
    return Promise.reject(error);
  }
  return new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).request(
      url,
      {
        method: options.method,
        headers: { accept: "*/*", ...options.headers, "content-length": String(Buffer.byteLength(options.body)) },
        signal: options.signal,
        agent: false,
        lookup: guardedLookup as LookupFunction,
      },
      (response) => {
        resolve({ status: response.statusCode ?? 0 });
        response.destroy();
      },
    );
    request.on("error", reject);
    request.end(options.body);
  });
}
