/** Makes build/landmarks.sqlite, all that the server knows about landmarks: bun run landmarks. */
import { mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { Db } from "../../src/lib/city-maker/catalogue";
import type { Row } from "../../src/lib/city-maker/landmarks";
import { reachOf, writer } from "./database";
import { appRow, modelReader, packNames, packRows, type PackRow } from "./packs";

const root = "public/projects/landmarks", out = "build/landmarks.sqlite", draft = `${out}.${process.pid}`;
mkdirSync("build", { recursive: true });
const db = new DatabaseSync(draft);
try {
  const { add, finish } = writer(db as unknown as Db);
  const listed: Row[] = JSON.parse(readFileSync(`${root}/index.json`, "utf8"));
  for (const row of listed) {
    const data = row[7] ? readFileSync(`${root}/${row[0]}.bin`) : undefined;
    add(row, data, data && reachOf(data));
  }
  const found: { row: PackRow; name: string; at: number }[] = [];
  for (const name of packNames()) {
    let at = 0;
    for (const row of packRows(name)) {
      found.push({ row, name, at });
      at += row[7];
    }
  }
  found.sort((a, b) => b.row[9] - a.row[9]);
  const readers = new Map(packNames().map((name) => [name, modelReader(name)]));
  for (const { row, name, at } of found) add(appRow(row), row[7] ? readers.get(name)!.read(at, row[7]) : undefined, row[8]);
  for (const reader of readers.values()) reader.close();
  finish();
  db.close();
  // The one in use stays until this one is complete.
  renameSync(draft, out);
  console.log(`${listed.length + found.length} landmarks in ${out}`);
} finally {
  rmSync(draft, { force: true });
}
