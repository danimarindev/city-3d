/** Checks the headers of the built app, which only a real server sends. Run it after `bun run build`. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const port = 3987, home = `http://127.0.0.1:${port}/city`;
const server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", `${port}`, "-H", "127.0.0.1"], { stdio: ["ignore", "ignore", "inherit"] });

async function started() {
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error("The server stopped. Is the app built, and the port free?");
    try {
      return await fetch(home);
    } catch {
      await sleep(250);
    }
  }
  throw new Error("The server did not start");
}

try {
  await started();
  const nonces = new Set<string>();
  for (const [path, status] of [["", 200], ["?q=%3Cscript%3Ealert(1)%3C/script%3E&at=41.6,2.3", 200], ["/missing", 404]] as const) {
    const response = await fetch(home + path), html = await response.text();
    assert.equal(response.status, status, path);
    const nonce = response.headers.get("content-security-policy")?.match(/'nonce-([^']+)'/)?.[1];
    assert.ok(nonce, `${path} has no nonce`);
    nonces.add(nonce);
    // A script without it would not run: the page would be dead.
    const scripts = html.match(/<script\b[^>]*>/gi) ?? [];
    assert.ok(scripts.length > 0 && scripts.every((tag) => tag.includes(`nonce="${nonce}"`)), `${path} has scripts without the nonce`);
    assert.ok(!html.includes("<script>alert"), "The name of a link is escaped");
  }
  assert.equal(nonces.size, 3);

  for (const path of ["", "/projects/monuments", "/projects/city.jpg", "/projects/card/nothing.jpg"]) {
    const { headers } = await fetch(home + path);
    assert.equal(headers.get("x-content-type-options"), "nosniff", path);
    assert.equal(headers.get("x-frame-options"), "SAMEORIGIN", path);
    assert.equal(headers.get("x-powered-by"), null, path);
  }
  for (const path of ["/projects/landmarks/eiffel-tower.bin", "/projects/tiles/8296-5636.pbf"]) {
    const { headers, status } = await fetch(home + path);
    assert.equal(status, 200, path);
    assert.match(headers.get("cache-control") ?? "", /max-age=86400/, path);
    assert.equal(headers.get("x-content-type-options"), "nosniff", path);
  }
  const optimizer = await fetch(`${home}/_next/image?url=%2Fcity%2Fprojects%2Fcity.jpg&w=640&q=75`);
  assert.equal(optimizer.status, 404, "The image optimizer is closed");
  console.log("The built app sends the expected headers.");
} finally {
  server.kill();
}
