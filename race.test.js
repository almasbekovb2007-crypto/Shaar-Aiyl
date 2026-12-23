import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { database } from "./database.js";
import { booking } from "./booking.js";
import { id, local } from "./core.js";
test(
  "PostgreSQL: exactly one of two clients reserves the final Sprinter seat",
  { skip: !process.env.DATABASE_URL },
  async () => {
    const connectionString = process.env.DATABASE_URL;
    const root = new pg.Client({ connectionString });
    await root.connect();
    const schema = "test_" + id();
    const url = new URL(connectionString);
    url.searchParams.set("options", "-c search_path=" + schema);
    await root.query("CREATE SCHEMA " + schema);
    const stores = [];
    try {
      const start = local(Date.now() + 86400000);
      const seed = () => ({
        users: [{ id: "driver" }],
        bookings: [],
        trips: [
          {
            id: "trip",
            start,
            end: start,
            close: start,
            driver: "driver",
            status: "open",
            capacity: 18,
            blocked: Array.from({ length: 17 }, (_, i) => i + 1),
            stops: [{ offset: 0, name: "A" }],
          },
        ],
        notices: [],
        codes: {},
        sessions: {},
        reviews: [],
      });
      for (let i = 0; i < 2; i++) stores.push(await database(url.href, seed));
      const results = await Promise.allSettled(
        stores.map((store, i) =>
          store.tx((d) =>
            booking(
              d,
              "book",
              {
                name: "P" + i,
                phone: "123456789",
                extra: "123456780",
                seat: 18,
                trip: "trip",
                stop: 0,
              },
              null,
              { email: i + "@example.test", tickets: [] },
            ),
          ),
        ),
      );
      assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
      assert.match(
        results.find((x) => x.status === "rejected").reason.message,
        /Место занято/,
      );
      assert.equal(await stores[0].tx((d) => d.bookings.length), 1);
      await assert.rejects(
        stores[0].tx((d) => d.bookings.push({ ...d.bookings[0], id: id() })),
        { code: "23505" },
      );
    } finally {
      for (const store of stores) await store.close();
      await root.query("DROP SCHEMA " + schema + " CASCADE");
      await root.end();
    }
  },
);
