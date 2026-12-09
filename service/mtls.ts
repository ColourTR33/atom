// TLS 1.3 + mutual-TLS API gateway (task 2.2). Each request must present a
// Device_Certificate chaining to the service CA; the CN is the device id.
// An unauthorised or certless request is denied with an authentication error;
// a revoked device id is denied with a revocation error. The request body is a
// JSON ServiceRequest; the reply is the JSON ServiceResponse from the gate.

import https from "node:https";
import type { AddressInfo } from "node:net";
import type { TLSSocket } from "node:tls";
import { GateService } from "./gate-service.ts";
import type { ServiceRequest, ServiceResponse } from "./gate-service.ts";

export interface MtlsOptions {
  key: Buffer | string;
  cert: Buffer | string;
  ca: Buffer | string;
  revoked?: Set<string>; // revoked device ids (certificate CN)
}

export interface RunningService {
  service: GateService;
  port: number;
  close: () => Promise<void>;
}

export function startService(opts: MtlsOptions): Promise<RunningService> {
  const service = new GateService();
  const revoked = opts.revoked ?? new Set<string>();

  const server = https.createServer({
    key: opts.key,
    cert: opts.cert,
    ca: opts.ca,
    requestCert: true,
    rejectUnauthorized: false, // decide in-handler so we can return a structured error
    minVersion: "TLSv1.2",
  }, (req, res) => {
    const socket = req.socket as TLSSocket;
    const reply = (code: number, body: ServiceResponse) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };

    if (!socket.authorized) {
      reply(401, { ok: false, error: "authentication required: " +
        (socket.authorizationError ? String(socket.authorizationError) : "no client certificate") });
      return;
    }
    const cert = socket.getPeerCertificate();
    const deviceId = cert && cert.subject ? cert.subject.CN : "";
    if (!deviceId) {
      reply(401, { ok: false, error: "client certificate has no CN" });
      return;
    }
    if (revoked.has(deviceId)) {
      reply(403, { ok: false, error: "device certificate revoked: " + deviceId });
      return;
    }

    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      let parsed: ServiceRequest;
      try {
        parsed = JSON.parse(raw) as ServiceRequest;
      } catch {
        reply(400, { ok: false, error: "invalid JSON request" });
        return;
      }
      const out = service.handle(parsed, deviceId);
      reply(out.ok ? 200 : 409, out);
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const port = (server.address() as AddressInfo).port;
      resolve({
        service,
        port,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}