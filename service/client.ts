// Minimal client harness over mutual TLS (task 2.3). Presents the device key +
// cert, verifies the server against the CA (servername localhost), and POSTs a
// JSON ServiceRequest. Omit key/cert to exercise the certless rejection path.

import https from "node:https";

export interface ClientOptions {
  host: string;
  port: number;
  ca: Buffer | string;
  key?: Buffer | string;
  cert?: Buffer | string;
}

export interface CallResult {
  status: number;
  body: any;
}

export function makeClient(opts: ClientOptions): (request: unknown) => Promise<CallResult> {
  return function call(request: unknown): Promise<CallResult> {
    const payload = JSON.stringify(request);
    return new Promise<CallResult>((resolve, reject) => {
      const req = https.request({
        host: opts.host,
        port: opts.port,
        method: "POST",
        path: "/",
        ca: opts.ca,
        key: opts.key,
        cert: opts.cert,
        servername: "localhost",
        rejectUnauthorized: true, // the client verifies the server cert against the CA
        agent: false, // fresh connection per call; no keep-alive to drain on close
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(payload),
        },
      }, (res) => {
        let raw = "";
        res.on("data", (c) => { raw += c; });
        res.on("end", () => {
          let body: any = null;
          try {
            body = raw ? JSON.parse(raw) : null;
          } catch {
            body = raw;
          }
          resolve({ status: res.statusCode ?? 0, body });
        });
      });
      req.on("error", reject);
      req.write(payload);
      req.end();
    });
  };
}