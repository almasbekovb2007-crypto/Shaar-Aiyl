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
export function initial() {
  const d = {
    users: [],
    trips: [],
    bookings: [],
    reviews: [],
    notices: [],
    sessions: {},
    codes: {},
  };
  {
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
}
