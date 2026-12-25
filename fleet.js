import {
  id,
  clean,
  required,
  phone,
  number,
  ensure,
  password,
  notice,
  time,
  local,
} from "./core.js";
import { tell } from "./booking.js";
import {enqueue,recipients} from "./alerts.js";
export function fleet(d, a, p, u, s, photo) {
  if (a === "register" || a === "resubmit") {
    const again = a === "resubmit";
    if (again) ensure(u?.state === "rejected");
    else
      ensure(
        s.email && !d.users.some((v) => v.email === s.email),
        "Проверьте почту или войдите",
      );
    const fields = {
      state: "pending",
      name: required(p.name),
      phone: phone(p.phone),
      car: required(p.car),
      plate: required(p.plate),
      color: required(p.color),
      capacity: Math.floor(number(p.capacity, 1, 35)),
      photo: required(photo),
      lang: p.lang,
      reason: "",
    };
    if (again) Object.assign(u, fields);
    else {
      const driver = {
        ...fields,
        ...(s.googleId
          ? { googleId: s.googleId }
          : { hash: password(p.password) }),
        email: s.email,
        role: "driver",
        id: id(),
      };
      d.users.push(driver);
      s.user = driver.id;
      delete s.googleId;
      delete s.email;
      s.tickets = [];
    }
    return;
  }
  if (a === "verify") {
    ensure(u?.role === "admin");
    const v = d.users.find((v) => v.id === p.driver && v.role === "driver");
    ensure(v && v.state === "pending");
    v.reason = p.accept ? "" : required(p.reason);
    v.state = p.accept ? "approved" : "rejected";
    v.audit = [
      ...(v.audit || []),
      { by: u.id, at: local(), state: v.state, reason: v.reason },
    ];
    notice(
      d,
      v,
      p.accept ? "Анкета одобрена" : "Анкета отклонена. " + v.reason,
      p.accept ? "Анкета кабыл алынды" : "Анкета четке кагылды. " + v.reason,
    );
    return;
  }
  if (a === "moderate") {
    ensure(u?.role === "admin");
    const r = d.reviews.find((r) => r.id === p.review);
    ensure(r);
    r.hidden = required(p.reason);
    return;
  }
  ensure(u?.state === "approved" && u.role === "driver");
  if (a === "publish") {
    const from = required(p.from),
      to = required(p.to);
    ensure(from.toLowerCase() !== to.toLowerCase(), "Выберите разные пункты");
    const start = required(p.start),
      end = required(p.end),
      close = p.close || start;
    ensure(
      time(start) >= time(close) &&
        time(close) > Date.now() &&
        time(end) > time(start),
      "Проверьте дату и время",
    );
    ensure(
      Array.isArray(p.stops) && p.stops.length && p.stops.length <= 30,
      "Добавьте остановку",
    );
    const stops = p.stops.map((x, i) => ({
      name: required(x.name),
      offset: number(x.offset, 0, 1440),
      lat: number(required(x.lat), -90, 90),
      lng: number(required(x.lng), -180, 180),
    }));
    ensure(
      stops.every((x, i) =>
        i
          ? x.offset > stops[i - 1].offset &&
            time(start) + x.offset * 60000 < time(end)
          : x.offset === 0,
      ),
      "Проверьте время остановок",
    );
    const blocked = [
      ...new Set(p.blocked.map((n) => Math.floor(number(n, 1, u.capacity)))),
    ];
    const trip = {
      id: id(),
      driver: u.id,
      status: "open",
      from,
      to,
      start,
      end,
      close,
      price: number(p.price, 1, 100000),
      limit: number(p.limit, 0, 500),
      capacity: u.capacity,
      blocked,
      stops,
    };
    d.trips.unshift(trip);
    return trip.id;
  }
  const t = d.trips.find((t) => t.id === p.trip && t.driver === u.id);
  ensure(t);
  const list = d.bookings.filter((b) => b.trip === t.id);
  if (a === "location") {
    ensure(
      ["open", "moving"].includes(t.status) &&
        Date.now() >= time(t.start) - 3600000 &&
        Date.now() < time(t.end) + 7200000,
      "Геолокация доступна за час до выезда и в пути",
    );
    t.geo = p.off
      ? null
      : {
          lat: number(p.lat, -90, 90),
          lng: number(p.lng, -180, 180),
          at: Date.now(),
        };
    return;
  }
  if (a === "start") {
    ensure(t.status === "open");
    t.status = "moving";
    return;
  }
  if (a === "finish") {
    ensure(t.status === "moving");
    t.status = "done";
    delete t.geo;
    for (const b of list)
      if (b.board === "yes" && b.status === "ok")
        tell(d, b, "Оцените поездку", "Сапарды баалаңыз");
    return;
  }
  ensure(
    (['abort','reschedule'].includes(a) && t.status === "open") ||
      (a === "delay" && ["open", "moving"].includes(t.status)),
  );
  if(a==="reschedule"){
    ensure(t.status==='open'&&time(t.start)>Date.now())
    const delta=time(p.start)-time(t.start)
    ensure(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(p.start)&&time(t.close)+delta>Date.now(),'Проверьте время отправления')
    const changes=[]
    if(delta){
      changes.push(t.start.replace('T',' ')+' → '+p.start.replace('T',' '))
      t.start=p.start;t.close=local(time(t.close)+delta);t.end=local(time(t.end)+delta)
      delete t.reminded;delete t.geo
    }
    if(p.stop!==''){
      const x=t.stops[Number(p.stop)]
      ensure(x,'Остановка не найдена')
      const name=required(p.name)
      const lat=number(required(p.lat),-90,90),lng=number(required(p.lng),-180,180)
      if(x.name!==name||x.lat!==lat||x.lng!==lng){
        changes.push(x.name+' → '+name+' ('+lat+', '+lng+')')
        Object.assign(x,{name,lat,lng})
      }
    }
    ensure(changes.length,'Измените время или остановку')
    t.delay=changes.join('; ')+' · '+required(p.reason,500)
  }
  const cancel = a === "abort", changed=a==='reschedule',
    msg = changed?t.delay:required(p.reason,500);
  if (cancel) {
    t.status = "cancelled";
    t.reason = msg;
    delete t.geo;
  } else t.delay = msg;
  const event=id();t.latestEvent=event
  for(const b of list.filter(b=>recipients.includes(b.status))){
    if (cancel) {
      b.status = "cancelled";
      b.reason = msg;
    }
    enqueue(b,t,event,
      (cancel?"Рейс отменён. ":changed?"Изменение рейса. ":"Задержка. ")+msg,
      (cancel?"Каттам токтотулду. ":changed?"Каттам өзгөрдү. ":"Кечигүү. ")+msg,
    );
  }
}
