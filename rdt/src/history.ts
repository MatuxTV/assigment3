import { DatabaseSync } from "node:sqlite";
import type { TemperaturePoint } from "./contract.ts";

const MAX_POINTS = 500;

/** Temperature history on disk. */
export class History {
  #db: DatabaseSync;

  constructor(file: string) {
    this.#db = new DatabaseSync(file);
    this.#db.exec("CREATE TABLE IF NOT EXISTS temperature (t INTEGER PRIMARY KEY, value REAL NOT NULL)");
  }

  add(t: number, value: number): void {
    this.#db.prepare("INSERT OR REPLACE INTO temperature (t, value) VALUES (?, ?)").run(t, value);
  }

  /** Points in [from, to]; long intervals are averaged down to about MAX_POINTS. */
  range(from: number, to: number): TemperaturePoint[] {
    const bucket = Math.max(1, Math.ceil((to - from) / MAX_POINTS));
    const rows = this.#db
      .prepare(
        `SELECT CAST(AVG(t) AS INTEGER) AS t, AVG(value) AS value FROM temperature
         WHERE t BETWEEN ? AND ? GROUP BY CAST(t / ? AS INTEGER) ORDER BY t`,
      )
      .all(from, to, bucket);
    return rows.map((r) => ({ t: Number(r.t), value: Number(r.value) }));
  }

  close(): void {
    this.#db.close();
  }
}
