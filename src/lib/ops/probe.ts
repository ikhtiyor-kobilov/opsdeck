import { Resolver } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls, { type PeerCertificate, type TLSSocket } from "node:tls";
import type { Monitor } from "@/db/schema";
import { parseHostPort, statusAccepted, type CheckResult } from "@/lib/ops/monitor-rules";
import { BlockedAddressError, assertAllowedHost, guardedLookup } from "@/lib/ops/net-guard";

/** One look at a target from this server. Never throws: a failure is a result. */

type Target = Pick<Monitor, "kind" | "target" | "config" | "timeoutMs">;

const MAX_REDIRECTS = 5;
/** Enough to find a keyword; the rest of a large page is not downloaded. */
const MAX_BODY_BYTES = 256 * 1024;
const USER_AGENT = "OpsCraft-Monitor/1.0";

type Certificate = Pick<CheckResult, "certExpiresAt" | "certIssuer">;

function readCertificate(certificate: PeerCertificate | undefined): Certificate {
  if (!certificate?.valid_to) return {};
  const issuer = certificate.issuer?.O ?? certificate.issuer?.CN;
  return { certExpiresAt: new Date(certificate.valid_to), certIssuer: (Array.isArray(issuer) ? issuer[0] : issuer)?.slice(0, 120) ?? null };
}

type HttpAnswer = Certificate & { status: number; location: string | null; body: string };

/** One request without following anything. Shared with webhook deliveries. */
export function guardedRequest(address: string, options: { method: string; headers?: Record<string, string>; body?: string; signal: AbortSignal; verifyTls?: boolean; readBody?: boolean }): Promise<HttpAnswer> {
  const url = new URL(address);
  if (url.protocol !== "http:" && url.protocol !== "https:") return Promise.reject(new Error("Must be an http(s) link"));
  const host = url.hostname.replace(/^\[|\]$/g, "");
  try {
    assertAllowedHost(host);
  } catch (error) {
    return Promise.reject(error);
  }
  return new Promise((resolve, reject) => {
    const secure = url.protocol === "https:";
    const request = (secure ? https : http).request(
      url,
      {
        method: options.method,
        headers: { "user-agent": USER_AGENT, accept: "*/*", ...options.headers, ...(options.body === undefined ? {} : { "content-length": String(Buffer.byteLength(options.body)) }) },
        signal: options.signal,
        // A pooled connection would hide a host that no longer accepts new ones.
        agent: false,
        lookup: guardedLookup as net.LookupFunction,
        ...(secure ? { rejectUnauthorized: options.verifyTls !== false } : {}),
      },
      (response) => {
        const certificate = secure ? readCertificate((response.socket as TLSSocket).getPeerCertificate()) : {};
        const answer = (body: string) => resolve({ ...certificate, status: response.statusCode ?? 0, location: response.headers.location ?? null, body });
        if (!options.readBody) {
          answer("");
          response.destroy();
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        const finish = () => answer(Buffer.concat(chunks).toString("utf8"));
        response.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
          size += chunk.length;
          if (size >= MAX_BODY_BYTES) {
            finish();
            response.destroy();
          }
        });
        response.on("end", finish);
        response.on("error", reject);
      },
    );
    request.on("error", reject);
    request.end(options.body);
  });
}

async function checkHttp({ target, config }: Target, signal: AbortSignal): Promise<Omit<CheckResult, "latencyMs">> {
  let address = target;
  let certificate: Certificate = {};
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const answer = await guardedRequest(address, { method: config.method ?? "GET", signal, verifyTls: config.verifyTls, readBody: Boolean(config.keyword) });
    // The certificate of the address people type, not of where it sends them.
    if (hop === 0) certificate = { certExpiresAt: answer.certExpiresAt ?? null, certIssuer: answer.certIssuer ?? null };
    if (config.followRedirects !== false && answer.status >= 300 && answer.status < 400 && answer.location) {
      address = new URL(answer.location, address).href;
      continue;
    }
    if (!statusAccepted(answer.status, config.expectStatus)) return { ok: false, detail: `HTTP ${answer.status}`, ...certificate };
    if (config.keyword && answer.body.includes(config.keyword) === Boolean(config.keywordAbsent)) return { ok: false, detail: config.keywordAbsent ? "Forbidden text found" : "Expected text not found", ...certificate };
    return { ok: true, detail: `HTTP ${answer.status}`, ...certificate };
  }
  return { ok: false, detail: "Too many redirects", ...certificate };
}

function checkSocket({ kind, target, config }: Target, signal: AbortSignal): Promise<Omit<CheckResult, "latencyMs">> {
  const address = parseHostPort(target, kind === "tls" ? 443 : undefined);
  if (!address) throw new Error("Must be host:port");
  assertAllowedHost(address.host);
  return new Promise((resolve, reject) => {
    const done = (result: Omit<CheckResult, "latencyMs">) => {
      socket.destroy();
      resolve(result);
    };
    const lookup = guardedLookup as net.LookupFunction;
    // The chain is judged by hand, so that an expired certificate still tells its date.
    const socket =
      kind === "tls"
        ? tls.connect({ ...address, lookup, rejectUnauthorized: false, ...(net.isIP(address.host) ? {} : { servername: address.host }) }, function secured(this: TLSSocket) {
            const certificate = readCertificate(this.getPeerCertificate());
            const problem = this.authorized || config.verifyTls === false ? null : String(this.authorizationError ?? "Certificate not trusted");
            done({ ok: problem === null, detail: problem ?? this.getProtocol(), ...certificate });
          })
        : net.connect({ ...address, lookup }, () => done({ ok: true, detail: null }));
    socket.on("error", reject);
    signal.addEventListener("abort", () => socket.destroy(signal.reason instanceof Error ? signal.reason : new Error("Timed out")), { once: true });
  });
}

async function checkDns({ target, config, timeoutMs }: Target): Promise<Omit<CheckResult, "latencyMs">> {
  const type = config.dnsType ?? "A";
  const records = await new Resolver({ timeout: timeoutMs, tries: 1 }).resolve(target.trim(), type);
  const values = (Array.isArray(records) ? records : [records]).map((record) => (typeof record === "string" ? record : Array.isArray(record) ? record.join("") : "exchange" in record ? record.exchange : JSON.stringify(record)));
  const wanted = config.dnsExpect?.trim().toLowerCase().replace(/\.$/, "");
  if (wanted && !values.some((value) => value.toLowerCase().replace(/\.$/, "") === wanted)) return { ok: false, detail: `${type}: ${values.join(", ").slice(0, 200)}` };
  return { ok: true, detail: `${type}: ${values.join(", ").slice(0, 200)}` };
}

const NETWORK_ERRORS: Record<string, string> = {
  ECONNREFUSED: "Connection refused",
  ECONNRESET: "Connection reset",
  EHOSTUNREACH: "Host unreachable",
  ENETUNREACH: "Network unreachable",
  ENOTFOUND: "Name not found",
  EAI_AGAIN: "DNS did not answer",
  ENODATA: "No such DNS record",
  ETIMEOUT: "DNS did not answer",
  ETIMEDOUT: "Timed out",
  CERT_HAS_EXPIRED: "Certificate has expired",
  DEPTH_ZERO_SELF_SIGNED_CERT: "Self-signed certificate",
  ERR_TLS_CERT_ALTNAME_INVALID: "Certificate is for another name",
};

function explain(error: unknown): string {
  if (error instanceof BlockedAddressError) return error.message;
  const { name, code, message, cause } = error as { name?: string; code?: string; message?: string; cause?: { name?: string } };
  if (name === "AbortError" || name === "TimeoutError" || cause?.name === "TimeoutError") return "Timed out";
  return (code && NETWORK_ERRORS[code]) || (message || code || "Check failed").slice(0, 200);
}

export async function probe(target: Target): Promise<CheckResult> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  const signal = AbortSignal.timeout(target.timeoutMs);
  try {
    const result = target.kind === "http" ? await checkHttp(target, signal) : target.kind === "dns" ? await checkDns(target) : await checkSocket(target, signal);
    return { ...result, latencyMs: elapsed() };
  } catch (error) {
    return { ok: false, latencyMs: null, detail: explain(error) };
  }
}
