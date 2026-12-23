import express from "express";
import sharp from "sharp";
import multer from "multer";
import nodemailer from "nodemailer";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import {
  initial,
  ensure,
  email,
  id,
  matches,
  notice,
  taken,
  open,
  local,
  password,
} from "./core.js";
import { booking, sweep } from "./booking.js";
import { fleet } from "./fleet.js";

const env = process.env,
  demo = env.NODE_ENV !== "production",
  port = Number(env.PORT || 3000);
const dir =
  "data/" + (demo ? (env.PILOT_TEST === "1" ? "sandbox" : "demo") : "live");
mkdirSync(dir + "/photos", { recursive: true });
const db = new DatabaseSync(dir + "/pilot.sqlite");
db.exec("CREATE TABLE IF NOT EXISTS pilot(id INTEGER PRIMARY KEY, data TEXT)");
const save = db.prepare("INSERT OR REPLACE INTO pilot VALUES(1,?)");
const read = db.prepare("SELECT data FROM pilot WHERE id=1");
if (!read.get()) save.run(JSON.stringify(initial(demo)));
function tx(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const before = read.get().data;
    const d = JSON.parse(before);
    sweep(d);
    const result = fn(d);
    sweep(d);
    const after = JSON.stringify(d);
    if (before !== after) save.run(after);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
const mail = !demo && nodemailer.createTransport(env.SMTP_URL);
if (!demo)
  ensure(
    env.SMTP_URL && env.MAIL_FROM && env.BASE_URL?.startsWith("https://"),
    "Configure SMTP_URL, MAIL_FROM and BASE_URL",
  );
let mailing = false;
setInterval(async () => {
  if (mailing) return;
  mailing = true;
  try {
    const queue = tx((d) => {
      for (const k in d.sessions)
        if (d.sessions[k].expires < Date.now()) delete d.sessions[k];
      for (const k in d.codes)
        if (d.codes[k].expires < Date.now()) delete d.codes[k];
      return demo
        ? []
        : d.notices
            .filter(
              (n) =>
                !n.sent &&
                n.tries < 5 &&
                !(n.next > Date.now()) &&
                (!n.booking ||
                  d.bookings.some(
                    (b) => b.id === n.booking && b.status === n.status,
                  )),
            )
            .reverse()
            .slice(0, 10);
    });
    for (const n of queue) {
      let ok = false;
      try {
        await mail.sendMail({
          from: env.MAIL_FROM,
          to: n.to,
          subject: "Шаар&Айыл",
          text: n.body + "\n" + env.BASE_URL + n.link,
        });
        ok = true;
      } catch {
        console.error("Mail delivery failed", n.id);
      }
      tx((d) => {
        const item = d.notices.find((x) => x.id === n.id);
        if (item) {
          item.sent = ok;
          item.tries++;
          item.next = Date.now() + 30000 * item.tries;
        }
      });
    }
  } finally {
    mailing = false;
  }
}, 5000);
const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  res
    .set("X-Content-Type-Options", "nosniff")
    .set("Referrer-Policy", "strict-origin")
    .set(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data: https://*.tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    );
  next();
});
app.use(express.static("public"));
for (const [prefix, path] of Object.entries({
  icons: "lucide/dist/umd",
  font: "@fontsource-variable/manrope/files",
  map: "leaflet/dist",
}))
  app.use("/" + prefix, express.static("node_modules/" + path));
const limits = new Map();
setInterval(() => limits.clear(), 60000);
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method === "POST" && req.get("X-Shaar") !== "1")
    return res.sendStatus(403);
  const key = req.ip;
  limits.set(key, (limits.get(key) || 0) + 1);
  if (limits.get(key) > 300)
    return res.status(429).json({ error: "Слишком много запросов" });
  next();
});
const sid = (req) =>
  req.headers.cookie?.match(/(?:^|; )shaar=([a-f0-9]{40})/)?.[1];
function state(d, s, u) {
  const admin = u?.role === "admin",
    driver = u?.role === "driver";
  const own = (b) =>
    s.tickets.includes(b.id) || (s.email && s.email === b.email);
  const list = d.bookings.filter(own);
  const trips = d.trips.map(({ geo, ...t }) => {
    const pos =
      u?.id === t.driver ||
      list.some((b) => b.trip === t.id && b.status === "ok");
    return { ...t, busy: taken(d, t), open: open(t), geo: pos ? geo : null };
  });
  const bookings = driver
    ? d.bookings.filter((b) =>
        trips.some((t) => t.id === b.trip && t.driver === u.id),
      )
    : list;
  const reviews = d.reviews
    .filter((r) => !r.hidden)
    .map(({ email, ...r }) => ({ ...r, mine: !!email && s.email === email }));
  return {
    demo,
    now: local(),
    user: u ? { ...u, hash: undefined } : null,
    email: s.email,
    trips,
    bookings: bookings.map((b) => ({
      ...b,
      accessKey: undefined,
      queue:
        b.status === "waiting"
          ? d.bookings
              .filter((x) => x.trip === b.trip && x.status === "waiting")
              .indexOf(b) + 1
          : 0,
    })),
    reviews,
    drivers: d.users
      .filter((v) => v.role === "driver" && (admin || v.state === "approved"))
      .map(({ hash, email, audit, reason, photo, ...v }) =>
        admin ? { ...v, email, reason, photo, audit } : v,
      ),
    notices: d.notices
      .filter((n) => n.to && n.to === u?.email && !n.otp)
      .slice(0, 30),
  };
}
app.get("/api/state", (req, res) => {
  const result = tx((d) => {
    let k = sid(req);
    if (!d.sessions[k] || d.sessions[k].expires < Date.now()) {
      k = id();
      d.sessions[k] = { tickets: [], expires: Date.now() + 7 * 86400000 };
      res.cookie("shaar", k, {
        httpOnly: true,
        sameSite: "lax",
        secure: !demo,
        maxAge: 7 * 86400000,
      });
    }
    const s = d.sessions[k];
    const b = d.bookings.find(
      (x) =>
        x.accessKey &&
        x.accessKey === req.query.ticket &&
        x.email &&
        x.accessUntil > Date.now(),
    );
    if (b && !s.user && !s.tickets.includes(b.id)) s.tickets.push(b.id);
    return {
      ticket: b?.id,
      ...state(
        d,
        s,
        d.users.find((x) => x.id === s.user),
      ),
    };
  });
  res.json(result);
});
app.get("/api/photo/:name", (req, res) => {
  const d = JSON.parse(read.get().data),
    s = d.sessions[sid(req)];
  ensure(s && s.expires > Date.now());
  const u = d.users.find((x) => x.id === s.user),
    file = req.params.name;
  ensure(/^[a-f0-9]{40}\.(jpg|png|webp)$/.test(file));
  ensure(
    d.users.some(
      (v) => v.photo === file && (v.id === u?.id || u?.role === "admin"),
    ) ||
      d.bookings.some(
        (b) =>
          b.photo === file &&
          (s.tickets.includes(b.id) ||
            s.email === b.email ||
            d.trips.some((t) => t.id === b.trip && t.driver === u?.id)),
      ),
  );
  res.sendFile(file, { root: dir + "/photos" });
});
const upload = multer({
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 1 },
});
app.post("/api/action", upload.single("photo"), async (req, res) => {
  const p = JSON.parse(req.body.payload),
    a = p.action;
  if (req.file) {
    ensure(["register", "resubmit", "parcel"].includes(a) && sid(req));
    try {
      const decoder = sharp(req.file.buffer, { limitInputPixels: 36000000 });
      ensure(
        ["png", "jpeg", "webp"].includes((await decoder.metadata()).format),
      );
      req.file.buffer = await decoder
        .rotate()
        .resize({
          width: 1800,
          height: 1800,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw Error("Проверьте фото (JPG, PNG, WebP)");
    }
  }
  const result = tx((d) => {
    const k = sid(req),
      s = d.sessions[k];
    ensure(s && s.expires > Date.now(), "Обновите страницу");
    const u = d.users.find((x) => x.id === s.user);
    if (["code", "login", "reset"].includes(a)) {
      const tag = req.ip + ":auth";
      limits.set(tag, (limits.get(tag) || 0) + 1);
      ensure(
        limits.get(tag) <= 15,
        "Слишком много попыток. Попробуйте через минуту",
      );
    }
    if (a === "logout") {
      delete d.sessions[k];
      return {};
    }
    if (a === "demo") {
      ensure(demo);
      const v = d.users.find((x) => x.id === p.user);
      ensure(v);
      s.user = v.id;
      s.tickets = [];
      delete s.email;
      return {};
    }
    if (a === "code") {
      const to = email(p.email);
      ensure(
        !d.codes[k] || Date.now() - d.codes[k].at > 30000,
        "Подождите 30 секунд",
      );
      const value = String(randomInt(100000, 1000000));
      d.codes[k] = {
        to,
        value,
        at: Date.now(),
        expires: Date.now() + 600000,
        attempts: 0,
      };
      if (!demo) {
        notice(d, { email: to }, "Шаар&Айыл · " + value);
        d.notices[0].otp = true;
      }
      return { code: demo ? value : null };
    }
    if (a === "confirm" || a === "reset") {
      const c = d.codes[k];
      ensure(
        c && c.expires > Date.now() && c.attempts < 5,
        "Запросите новый код",
      );
      c.attempts++;
      if (p.code !== c.value) return { error: "Неверный код" };
      if (a === "reset") {
        const v = d.users.find((x) => x.email === c.to);
        ensure(v);
        v.hash = password(p.password);
        for (const key in d.sessions)
          if (d.sessions[key].user === v.id) delete d.sessions[key];
      } else s.email = c.to;
      delete d.codes[k];
      return {};
    }
    if (a === "login") {
      const v = d.users.find((x) => x.email === email(p.email));
      ensure(
        v?.hash && matches(p.password, v.hash),
        "Неверная почта или пароль",
      );
      s.user = v.id;
      s.tickets = [];
      delete s.email;
      return {};
    }
    let photo;
    if (req.file) {
      const buf = req.file.buffer;
      const ext =
        buf[0] === 255 && buf[1] === 216
          ? "jpg"
          : buf.toString("hex", 0, 8) === "89504e470d0a1a0a"
            ? "png"
            : buf.toString("ascii", 8, 12) === "WEBP"
              ? "webp"
              : null;
      ensure(
        ext && ["parcel", "register", "resubmit"].includes(a),
        "Только JPG, PNG, WebP",
      );
      photo = id() + "." + ext;
    }
    let out;
    if (
      [
        "register",
        "resubmit",
        "publish",
        "verify",
        "moderate",
        "abort",
        "delay",
        "start",
        "finish",
        "location",
      ].includes(a)
    )
      out = { trip: fleet(d, a, p, u, s, photo) };
    else out = booking(d, a, p, u, s, photo);
    if (photo) writeFileSync(dir + "/photos/" + photo, req.file.buffer);
    return out;
  });
  res.json(result);
});
app.use((err, req, res, next) =>
  res
    .status(400)
    .json({ error: err.code ? "Проверьте данные или файл" : err.message }),
);
app.listen(port, demo ? "127.0.0.1" : "0.0.0.0", () =>
  console.log("Шаар&Айыл http://localhost:" + port, demo ? "DEMO" : "LIVE"),
);
