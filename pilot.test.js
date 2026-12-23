import test from "node:test";
import assert from "node:assert/strict";
import { local, taken } from "./core.js";
import { booking, sweep } from "./booking.js";
import { fleet } from "./fleet.js";
function setup() {
  const d = {
    users: [
      { role: "admin", id: "a" },
      { id: "d", role: "driver", state: "approved", capacity: 18 },
      { id: "other", role: "driver" },
      { id: "new", role: "driver", state: "pending", capacity: 18 },
    ],
    trips: [
      {
        id: "t",
        driver: "d",
        from: "A",
        to: "B",
        limit: 5,
        price: 500,
        status: "open",
        blocked: [],
        stops: [{ name: "point", lat: 42, lng: 74, offset: 0 }],
      },
    ],
    notices: [],
    reviews: [],
    bookings: [],
  };
  const driver = d.users[1],
    admin = d.users[0];
  const t = d.trips[0];
  d.trips = [t];
  d.bookings = [];
  Object.assign(t, {
    capacity: 1,
    start: local(Date.now() + 1800000),
    close: local(Date.now() + 1800000),
    end: local(Date.now() + 7200000),
  });
  const s = { tickets: [], email: "one@example.test" };
  const form = {
    trip: t.id,
    name: "Test",
    phone: "+996000000011",
    extra: "+996000000012",
    seat: 1,
    stop: 0,
  };
  function act(a, p = {}, u = null, session = s, photo) {
    return booking(d, a, { ...form, ...p }, u, session, photo);
  }
  function drive(a, p = {}) {
    return fleet(d, a, { trip: t.id, ...p }, driver, {});
  }
  return { d, driver, admin, t, s, form, act, drive };
}
test("one seat shared by site and telephone, never double booked", () => {
  const { act, driver, d, t } = setup();
  const { ticket } = act("book");
  assert.throws(() => act("phone", {}, driver));
  assert.throws(() => act("book"));
  act("decision", { booking: ticket, accept: false }, driver);
  act("phone", {}, driver);
  assert.throws(() => act("book"));
  assert.equal(d.bookings[1].status, "ok");
  assert.deepEqual(taken(d, t), [1]);
});
test("first in queue holds the seat, expiry moves it to next person", () => {
  const { d, act, driver } = setup();
  act("phone", {}, driver);
  act("wait");
  const second = { email: "two@example.test", tickets: [] };
  const { ticket } = act("wait", {}, null, second);
  act("cancel", { booking: d.bookings[0].id }, driver);
  sweep(d);
  assert.deepEqual(
    d.bookings.map((x) => x.status),
    ["cancelled", "offer", "waiting"],
  );
  assert.throws(() => act("phone", {}, driver));
  d.bookings[1].until = Date.now() - 10;
  sweep(d);
  assert.equal(d.bookings[2].status, "offer");
  act("offer", { booking: ticket }, null, second);
  assert.equal(d.bookings[2].status, "pending");
});
test("parcel limit is inclusive, requires photo, leaves seats available", () => {
  const { d, act, t } = setup();
  assert.throws(() => act("parcel", { weight: t.limit }));
  assert.throws(() =>
    act("parcel", { weight: t.limit + 0.1 }, null, undefined, "p.jpg"),
  );
  act("parcel", { weight: t.limit }, null, undefined, "p.jpg");
  assert.deepEqual(taken(d, t), []);
});
test("foreign driver and passenger cannot decide or cancel a reservation", () => {
  const { d, act } = setup();
  const { ticket } = act("book");
  assert.throws(() =>
    act("decision", { booking: ticket, accept: true }, d.users[2]),
  );
  assert.throws(() =>
    act("cancel", { booking: ticket }, null, { tickets: [] }),
  );
  assert.equal(d.bookings[0].status, "pending");
});
test("driver verification needs a reason for rejection and controls publication", () => {
  const { d, admin, t } = setup(),
    u = d.users.at(-1);
  assert.throws(() => fleet(d, "publish", t, u, {}));
  assert.throws(() => fleet(d, "verify", { driver: u.id }, admin, {}));
  fleet(d, "verify", { driver: u.id, accept: true }, admin, {});
  const id = fleet(d, "publish", t, u, {});
  assert.notEqual(id, t.id);
  assert.equal(d.trips[0].driver, u.id);
});
test("cancellation stops GPS and covers both waitlist and tickets", () => {
  const { d, act, drive, t } = setup();
  act("book");
  act("wait");
  drive("location", { lat: 42.8, lng: 74.6 });
  assert.throws(() => drive("abort"));
  drive("abort", { reason: "test" });
  assert.equal(t.geo, undefined);
  assert.equal(
    d.bookings.every((b) => b.status === "cancelled"),
    true,
  );
  assert.throws(() => act("book"));
});
test("one review per boarded passenger after completion", () => {
  const { act, driver, drive } = setup();
  const { ticket } = act("book");
  const p = { booking: ticket, accept: true, present: true, stars: 5 };
  act("decision", p, driver);
  act("board", p, driver);
  assert.throws(() => act("review", p));
  drive("start");
  drive("finish");
  act("review", p);
  assert.throws(() => act("review", p));
});
