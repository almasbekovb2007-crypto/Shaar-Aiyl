import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
export const id = () => randomBytes(20).toString("hex");
export const ensure = (condition, msg = "Нет доступа") => {
  if (!condition) throw new Error(msg);
};
export const clean = (s, max = 100) =>
  String(s ?? "")
    .trim()
    .slice(0, max);
export function required(s, n = 100) {
  s = clean(s, n);
  ensure(s, "Заполните обязательные поля");
  return s;
}
export function number(s, min, max) {
  const v = Number(s);
  ensure(Number.isFinite(v) && v >= min && v <= max, "Проверьте число");
  return v;
}
export function phone(s) {
  const t = required(s, 25);
  ensure(
    /^\+?[\d ()-]{7,24}$/.test(t) && t.replace(/\D/g, "").length >= 7,
    "Проверьте номер",
  );
  return t;
}
export function email(s) {
  s = required(s, 200).toLowerCase();
  ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s), "Проверьте email");
  return s;
}
export function password(s, salt = id()) {
  ensure(
    typeof s === "string" && s.length >= 8 && s.length <= 128,
    "Пароль от 8 до 128 символов",
  );
  return salt + ":" + scryptSync(s, salt, 32).toString("hex");
}
export function matches(s, stored) {
  return timingSafeEqual(
    Buffer.from(password(s, stored.split(":")[0])),
    Buffer.from(stored),
  );
}
export const local = (ms = Date.now()) =>
  new Date(ms + 21600000).toISOString().slice(0, 16);
export const today = () => local().slice(0, 10);
export const time = (s) => Date.parse(s + ":00+06:00");
export const active = (b) => ["pending", "ok", "offer"].includes(b.status);
export const open = (t) => t.status === "open" && time(t.close) > Date.now();
export const taken = (d, t) => [
  ...new Set([
    ...t.blocked,
    ...d.bookings
      .filter((b) => b.trip === t.id && active(b) && b.seat)
      .map((b) => b.seat),
  ]),
];
export function notice(d, who, ru, ky = ru, link = "") {
  if (!who) return;
  d.notices.unshift({
    id: id(),
    to: who.email,
    body: who.lang === "ky" ? ky : ru,
    link,
    date: local(),
    sent: !who.email,
    tries: 0,
  });
}
export function initial(demo) {
  const d = {
    users: [],
    trips: [],
    bookings: [],
    reviews: [],
    notices: [],
    sessions: {},
    codes: {},
  };
  if (!demo) {
    ensure(
      process.env.ADMIN_PASSWORD && process.env.ADMIN_EMAIL,
      "Configure ADMIN_EMAIL and ADMIN_PASSWORD",
    );
    d.users.push({
      id: id(),
      role: "admin",
      name: "Администратор",
      email: email(process.env.ADMIN_EMAIL),
      hash: password(process.env.ADMIN_PASSWORD),
    });
    return d;
  }
  d.users.push({
    id: "admin",
    role: "admin",
    name: "Администратор",
    email: "admin@example.test",
  });
  const towns = [
    ["Кочкор", 42.21, 75.76, 500],
    ["Нарын", 41.43, 75.99, 700],
    ["Балыкчы", 42.46, 76.19, 400],
    ["Чолпон-Ата", 42.65, 77.08, 650],
  ];
  const city = { name: "Бишкек", lat: 42.875, lng: 74.569 };
  [
    "Азамат Токтосунов",
    "Бакыт Осмонов",
    "Нурбек Асанов",
    "Темир Садыков",
  ].forEach((name, j) => {
    let u = {
      id: "driver" + j,
      name,
      role: "driver",
      state: j === 3 ? "pending" : "approved",
      email: "driver" + j + "@example.test",
      phone: "+996 000 000 00" + j,
      car: [
        "Mercedes-Benz Sprinter",
        "Ford Transit",
        "Mercedes-Benz Sprinter",
        "Volkswagen Crafter",
      ][j],
      color: ["Белый", "Серебристый", "Белый", "Синий"][j],
      plate: "01 00" + j + " DEM",
      capacity: 16,
    };
    d.users.push(u);
    if (j === 3) return;
    [5, 5, 4, 5, 5, 5, 5, 5, 5, 5]
      .slice(j * 2)
      .forEach((stars, i) =>
        d.reviews.push({
          id: id(),
          driver: u.id,
          stars,
          body:
            [
              "Удобная посадка, приехали вовремя.",
              "Жакшы айдайт, рахмат!",
              "Всё прошло хорошо.",
            ][i] || "",
          date: today(),
        }),
      );
  });
  for (let day = 0; day < 8; day++)
    for (const [name, lat, lng, price] of towns)
      for (let rev = 0; rev < 2; rev++)
        for (let i = 0; i < 3; i++) {
          const from = rev ? { name, lat, lng } : city,
            to = rev ? city : { name, lat, lng };
          const date = local(Date.now() + 86400000 * day).slice(0, 10);
          const start = date + "T" + ["07:30", "12:00", "18:30"][i];
          const t = {
            id: id(),
            driver: "driver" + i,
            from: from.name,
            to: to.name,
            start,
            close: start,
            end: local(time(start) + (name === "Нарын" ? 5 : 3) * 3600000),
            status: "open",
            price: price + 50 * i,
            limit: [10, 5, 15][i],
            capacity: 16,
            blocked: [],
            stops: [
              {
                name: rev ? "Автовокзал" : "Западный автовокзал",
                lat: from.lat,
                lng: from.lng,
                offset: 0,
              },
              {
                name: rev ? "Центр" : "Аламединский рынок",
                lat: from.lat + 0.004,
                lng: from.lng + 0.06,
                offset: 25,
              },
            ],
          };
          d.trips.push(t);
          for (let n = 1; n <= [8, 11, 6][i]; n++)
            d.bookings.push({
              id: id(),
              trip: t.id,
              name: "Демо " + n,
              phone: "+996 000 000 000",
              seat: n,
              stop: n % 2,
              status: "ok",
              source: "phone",
            });
        }
  return d;
}
