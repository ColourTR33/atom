// Test-only PKI minted with openssl: a CA, a server cert (SAN localhost +
// 127.0.0.1), two CA-signed device certs, and one foreign self-signed cert.
// Used by the mTLS tests; nothing here ships. Keys are EC P-256, 2-day validity.

import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

export interface KeyPair { key: Buffer; cert: Buffer; }
export interface TestPki {
  dir: string;
  caCert: Buffer;
  server: KeyPair;
  devA: KeyPair;
  devB: KeyPair;
  foreign: KeyPair;
  cleanup: () => void;
}

export function opensslAvailable(): boolean {
  try {
    execFileSync("openssl", ["version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export function makeTestPki(): TestPki {
  const dir = mkdtempSync(join(tmpdir(), "atom-mtls-"));
  const p = (f: string) => join(dir, f);
  const run = (args: string[]) => execFileSync("openssl", args, { stdio: "pipe" });
  const genkey = (f: string) =>
    run(["ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", p(f)]);

  genkey("ca.key");
  run(["req", "-x509", "-new", "-key", p("ca.key"), "-out", p("ca.crt"), "-days", "2",
    "-subj", "/CN=Atom Test CA",
    "-addext", "basicConstraints=critical,CA:TRUE",
    "-addext", "keyUsage=critical,keyCertSign,cRLSign"]);

  const signLeaf = (name: string, subj: string, serial: string, san: boolean) => {
    genkey(name + ".key");
    const reqArgs = ["req", "-new", "-key", p(name + ".key"), "-out", p(name + ".csr"), "-subj", subj];
    if (san) reqArgs.push("-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1");
    run(reqArgs);
    const x = ["x509", "-req", "-in", p(name + ".csr"), "-CA", p("ca.crt"), "-CAkey", p("ca.key"),
      "-set_serial", serial, "-days", "2", "-out", p(name + ".crt")];
    if (san) x.push("-copy_extensions", "copy");
    run(x);
  };

  signLeaf("server", "/CN=localhost", "2", true);
  signLeaf("device-A", "/CN=device-A", "3", false);
  signLeaf("device-B", "/CN=device-B", "4", false);

  genkey("foreign.key");
  run(["req", "-x509", "-new", "-key", p("foreign.key"), "-out", p("foreign.crt"),
    "-days", "2", "-subj", "/CN=foreign"]);

  const pair = (name: string): KeyPair =>
    ({ key: readFileSync(p(name + ".key")), cert: readFileSync(p(name + ".crt")) });

  return {
    dir,
    caCert: readFileSync(p("ca.crt")),
    server: pair("server"),
    devA: pair("device-A"),
    devB: pair("device-B"),
    foreign: pair("foreign"),
    cleanup: () => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } },
  };
}