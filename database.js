import pg from "pg";
import { initial } from "./core.js";
import { sweep } from "./booking.js";

const tables = [
  "users",
  "trips",
  "bookings",
  "reviews",
  "notices",
  "sessions",
  "codes",
];
export async function database(connectionString, bootstrap = initial) {
  if (!connectionString) throw Error("DATABASE_URL required");
  const pool = new pg.Pool({ connectionString });
  for (const name of tables)
    await pool.query(
      "CREATE TABLE IF NOT EXISTS shaar_" +
        name +
        " (id text PRIMARY KEY, seq bigserial UNIQUE, payload jsonb NOT NULL)",
    );
  await pool.query(
    `CREATE UNIQUE INDEX IF NOT EXISTS shaar_one_seat ON shaar_bookings ((payload->>'trip'), ((payload->>'seat')::int)) WHERE payload->>'status' IN ('pending','ok','offer') AND payload->>'seat' IS NOT NULL`,
  );
  await pool.query(
    "CREATE UNIQUE INDEX IF NOT EXISTS shaar_user_email ON shaar_users (lower(payload->>'email'))",
  );
  await pool.query(
    "CREATE UNIQUE INDEX IF NOT EXISTS shaar_google ON shaar_users ((payload->>'googleId'))",
  );
  async function tx(fn) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // Serialize pilot state transitions, including FIFO handoff, across processes.
      await client.query("SELECT pg_advisory_xact_lock(72540091)");
      const d = {},
        original = {};
      for (const name of tables) {
        const { rows } = await client.query(
          "SELECT id,payload FROM shaar_" +
            name +
            " ORDER BY seq " +
            (["notices", "trips"].includes(name) ? "DESC" : "ASC"),
        );
        const index = Object.fromEntries(rows.map((r) => [r.id, r.payload]));
        original[name] = new Map(
          rows.map((r) => [r.id, JSON.stringify(r.payload)]),
        );
        d[name] = ["sessions", "codes"].includes(name)
          ? index
          : rows.map((r) => r.payload);
      }
      if (!d.users.length) Object.assign(d, bootstrap());
      sweep(d);
      const result = fn(d);
      sweep(d);
      for (const name of tables) {
        const entries = Array.isArray(d[name])
          ? d[name].map((row) => [row.id, row])
          : Object.entries(d[name]);
        const changes = [];
        for (const [key, value] of entries) {
          const json = JSON.stringify(value);
          if (original[name].get(key) !== json) changes.push([key, json]);
          original[name].delete(key);
        }
        if (original[name].size)
          await client.query(
            "DELETE FROM shaar_" + name + " WHERE id=ANY($1::text[])",
            [[...original[name].keys()]],
          );
        // Release prior holds before inserting or promoting the next reservation.
        if (name === "bookings")
          changes.sort((a, b) => Number(isHeld(a)) - Number(isHeld(b)));
        for (const pair of changes)
          await client.query(
            "INSERT INTO shaar_" +
              name +
              "(id,payload) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload",
            pair,
          );
      }
      await client.query("COMMIT");
      return result;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }
  await tx(() => {});
  return { tx, close: () => pool.end() };
}
function isHeld([, json]) {
  return ["pending", "offer", "ok"].includes(JSON.parse(json).status);
}
