import express from "express";
import {pollBot,bot,pair,disconnect,telegramSender} from "./telegram.js"
import {pushKey,pushSender,subscribe} from "./push.js"
import {runWorker,emailSender,customer} from "./alerts.js";
import { googleRoutes, googleReady } from "./google.js";
import sharp from "sharp";
import multer from "multer";
import nodemailer from "nodemailer";
import { database } from "./database.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import {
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
import { booking } from "./booking.js";
import { fleet } from "./fleet.js";

const env = process.env,
  production = env.NODE_ENV === "production",
  port = Number(env.PORT || 3000);
const dir = "data/live";
mkdirSync(dir + "/photos", { recursive: true });
const { tx } = await database(env.DATABASE_URL);
const mail =
  env.SMTP_URL && env.MAIL_FROM && nodemailer.createTransport(env.SMTP_URL);
if (production)
  ensure(
    env.SMTP_URL && env.MAIL_FROM && env.BASE_URL?.startsWith("https://"),
    "Configure SMTP_URL, MAIL_FROM and BASE_URL",
  );
const senders={email:emailSender(mail,env.MAIL_FROM),push:pushSender}
senders.telegram=telegramSender;pollBot(tx)
runWorker(tx,senders)
let mailing = false;
setInterval(async () => {
  if (mailing) return;
  mailing = true;
  try {
    const queue = await tx((d) => {
      for (const k in d.sessions)
        if (d.sessions[k].expires < Date.now()) delete d.sessions[k];
      for (const k in d.codes)
        if (d.codes[k].expires < Date.now()) delete d.codes[k];
      return !mail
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
      await tx((d) => {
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
      "default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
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
googleRoutes(app, tx, sid, production);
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
    enabledChannels:Object.keys(senders).filter(k=>senders[k]),
    bot,pushKey,googleReady,
    googleSignup: !!s.googleId && !u,
    now: local(),
    user: u ? { ...u, hash: undefined } : null,
    email: s.email,
    trips,
    bookings: bookings.map((b) => ({
      ...b,
      accessKey: undefined,push:undefined,pushOn:!!b.push,chat:undefined,pair:undefined,telegramOn:!!b.chat,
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
      .map(({ hash, googleId, email, audit, reason, photo, ...v }) =>
        admin ? { ...v, email, reason, photo, audit } : v,
      ),
    notices: d.notices
      .filter((n) => n.to && n.to === u?.email && !n.otp)
      .slice(0, 30),
  };
}
app.get("/api/state", async (req, res) => {
  const result = await tx((d) => {
    let k = sid(req);
    if (!d.sessions[k] || d.sessions[k].expires < Date.now()) {
      k = id();
      d.sessions[k] = { tickets: [], expires: Date.now() + 7 * 86400000 };
      res.cookie("shaar", k, {
        httpOnly: true,
        sameSite: "lax",
        secure: production,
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
app.get("/api/photo/:name", async (req, res) => {
  const d = await tx((d) => d),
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
  const result = await tx((d) => {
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
    if (a === "code") {
      ensure(mail, "Почтовый сервис не настроен");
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
      {
        notice(d, { email: to }, "Шаар&Айыл · " + value);
        d.notices[0].otp = true;
      }
      return {};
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
      } else {
        delete s.googleId;
        s.email = c.to;
      }
      delete d.codes[k];
      return {};
    }
    if (a === "login") {
      const v = d.users.find((x) => x.email === email(p.email));
      ensure(
        v?.hash && matches(p.password, v.hash),
        "Неверная почта или пароль",
      );
      delete s.googleId;
      s.user = v.id;
      s.tickets = [];
      delete s.email;
      return {};
    }
    if(a==='push'){subscribe(customer(d,s,p),p.subscription);return {}}
    if(a==='telegram'){
      const b=customer(d,s,p)
      if(p.off){disconnect(b);return {}}
      ensure(bot&&!b.chat)
      return {key:pair(b)}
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
        "delay","reschedule",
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
app.listen(port, production ? "0.0.0.0" : "127.0.0.1", () =>
  console.log("Шаар&Айыл http://localhost:" + port, "PostgreSQL"),
);
