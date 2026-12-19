import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { resolve } from "node:path";
import worker from "../dist/server/index.js";

if (Number(process.versions.node.split(".")[0]) < 22) {
  throw new Error("Local multiplayer development requires Node.js 22 or newer (node:sqlite).");
}

const { DatabaseSync } = await import("node:sqlite");
const root = resolve(import.meta.dirname, "..");
const database = new DatabaseSync(":memory:");

for (const filename of ["0000_rooms.sql", "0001_room_capacity.sql"]) {
  const migration = await readFile(resolve(root, "drizzle", filename), "utf8");
  database.exec(migration.replaceAll("--> statement-breakpoint", ";"));
}

const DB = {
  prepare(sql) {
    let values = [];
    return {
      bind(...bound) { values = bound; return this; },
      async first() { return database.prepare(sql).get(...values); },
      async run() {
        const result = database.prepare(sql).run(...values);
        return { meta: { changes: Number(result.changes) } };
      }
    };
  }
};

const port = Number(process.env.PORT) || 8787;
const server = createServer(async (incoming, outgoing) => {
  try {
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const request = new Request(new URL(incoming.url, `http://${incoming.headers.host || `127.0.0.1:${port}`}`), {
      method: incoming.method,
      headers: incoming.headers,
      ...(body.length ? { body } : {})
    });
    const response = await worker.fetch(request, { DB });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (caught) {
    console.error(caught);
    if (!outgoing.headersSent) outgoing.writeHead(500, { "content-type": "application/json; charset=utf-8" });
    outgoing.end(JSON.stringify({ error: "Local room server error." }));
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Flux Clash multiplayer dev server running at http://127.0.0.1:${port}`);
  const addresses = Object.values(networkInterfaces()).flatMap((interfaces) => interfaces || [])
    .filter((address) => address.family === "IPv4" && !address.internal)
    .map((address) => address.address);
  for (const address of addresses) console.log(`Same-Wi-Fi address: http://${address}:${port}`);
  console.log("Rooms use an in-memory database and are cleared when the server stops.");
});
