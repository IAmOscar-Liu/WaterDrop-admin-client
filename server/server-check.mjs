import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createApp } from "./app.mjs";

async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${server.address().port}`;
}
async function close(server) {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

test("built server serves SPA routes and forwards API auth, cookies and multipart", async () => {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "waterdrop-admin-server-"),
  );
  await mkdir(path.join(directory, "assets"));
  await writeFile(
    path.join(directory, "index.html"),
    "<!doctype html><title>Admin</title>",
  );
  await writeFile(
    path.join(directory, "assets", "app-hash.js"),
    "window.admin=true;",
  );
  const received = [];
  const upstream = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    received.push({
      path: request.url,
      auth: request.headers.authorization,
      cookie: request.headers.cookie,
      type: request.headers["content-type"],
      body: Buffer.concat(chunks).toString(),
    });
    response.setHeader("Content-Type", "application/json");
    response.setHeader(
      "Set-Cookie",
      "refresh=value; Domain=upstream.test; Path=/; HttpOnly; SameSite=Strict",
    );
    response.statusCode = request.url.startsWith("/api/missing") ? 404 : 200;
    response.end(JSON.stringify({ success: true }));
  });
  const target = await listen(upstream);
  const server = http.createServer(
    createApp({ directory, environment: "dev", target }),
  );
  const origin = await listen(server);
  try {
    const page = await fetch(origin + "/consents", {
      headers: { Accept: "text/html" },
    });
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<title>Admin<\/title>/);
    assert.equal(page.headers.get("cache-control"), "no-store");
    const asset = await fetch(origin + "/assets/app-hash.js");
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("cache-control"), /immutable/);
    assert.equal((await fetch(origin + "/assets/missing.js")).status, 404);
    const body = new FormData();
    body.set("version", "v2");
    body.set(
      "file",
      new Blob(["<html><body>條款</body></html>"], { type: "text/html" }),
      "terms.html",
    );
    const uploaded = await fetch(
      origin + "/api/admin/user-consent/versions?page=1",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer test-token",
          Cookie: "refresh=value",
        },
        body,
      },
    );
    assert.equal(uploaded.status, 200);
    assert.doesNotMatch(uploaded.headers.get("set-cookie"), /Domain=/i);
    assert.match(uploaded.headers.get("set-cookie"), /HttpOnly/);
    assert.equal(received[0].path, "/api/admin/user-consent/versions?page=1");
    assert.equal(received[0].auth, "Bearer test-token");
    assert.equal(received[0].cookie, "refresh=value");
    assert.match(received[0].type, /multipart\/form-data; boundary=/);
    assert.match(received[0].body, /條款/);
    const missing = await fetch(origin + "/api/missing");
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).success, true);
    await close(upstream);
    const unavailable = await fetch(origin + "/api/admin/account/me");
    assert.equal(unavailable.status, 502);
    assert.equal((await unavailable.json()).code, "API_UNAVAILABLE");
  } finally {
    await close(server);
    if (upstream.listening) await close(upstream);
    await rm(directory, { recursive: true, force: true });
  }
});

test("built server rejects unknown environments and invalid upstream protocols", () => {
  assert.throws(
    () => createApp({ directory: "/tmp", environment: "other" }),
    /API_ENV/,
  );
  assert.throws(
    () => createApp({ directory: "/tmp", target: "file:///tmp" }),
    /Invalid API_PROXY_TARGET/,
  );
});

test("runtime env files configure ports with environment and shell precedence", async () => {
  const { default: runtime } = await import("./runtime-env.cjs");
  const root = await mkdtemp(path.join(os.tmpdir(), "waterdrop-admin-env-"));
  try {
    const load = (environment, env = {}) =>
      runtime.loadRuntimeEnv(environment, { root, env });
    assert.equal(load("dev").PORT, "9001");
    assert.equal(load("stg").PORT, "9002");
    await writeFile(
      path.join(root, ".env"),
      "PORT=9010\nHOST=0.0.0.0\nPRIVATE_KEY=not-forwarded\n",
    );
    assert.equal(load("dev").PORT, "9010");
    assert.equal(load("dev").HOST, "0.0.0.0");
    assert.equal(load("dev").PRIVATE_KEY, undefined);
    await writeFile(path.join(root, ".env.dev"), "PORT=9011\n");
    await writeFile(path.join(root, ".env.stg"), "PORT=9012\n");
    assert.equal(load("dev").PORT, "9011");
    assert.equal(load("stg").PORT, "9012");
    await writeFile(path.join(root, ".env.dev.local"), "PORT=9013\n");
    assert.equal(load("dev").PORT, "9013");
    assert.equal(load("dev", { PORT: "9014" }).PORT, "9014");
    assert.equal(load("dev", { API_ENV: "stg" }).API_ENV, "dev");
    assert.throws(() => load("dev", { PORT: "invalid" }), /Invalid PORT/);
    assert.throws(() => load("other"), /API_ENV/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
