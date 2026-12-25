import {
  active,
  open,
  taken,
  notice,
  clean,
  phone,
  required,
  number,
  id,
  ensure,
  time,
  local,
} from "./core.js";
export function tell(d, b, ru, ky) {
  const t = d.trips.find((t) => t.id === b.trip),
    place = t.stops[b.stop];
  const route =
    t.from +
    " → " +
    t.to +
    ", " +
    local(time(t.start) + place.offset * 60000).replace("T", " ") +
    " · " +
    place.name +
    ". ";
  if (!b.email) return;
  b.accessKey ??= id();
  b.accessUntil = Math.max(time(t.end), Date.now()) + 7 * 86400000;
  notice(d, b, route + ru, route + ky, "/?ticket=" + b.accessKey);
  d.notices[0].booking = b.id;
  d.notices[0].status = b.status;
}
export function sweep(d) {
  const now = Date.now();
  for (const t of d.trips) {
    if (
      t.status === "open" &&
      now >= time(t.start) - 3600000 &&
      now < time(t.start) &&
      !t.reminded
    ) {
      notice(
        d,
        d.users.find((u) => u.id === t.driver),
        "Скоро выезд в " + t.to + ". Включите геолокацию.",
        "Жолго чыгууга аз калды. Геолокацияны күйгүзүңүз.",
      );
      t.reminded = true;
    }
    if (t.geo && (now > time(t.end) + 7200000 || now - t.geo.at > 600000))
      delete t.geo;
  }
  const index = new Map(d.trips.map((t) => [t.id, t]));
  for (const b of d.bookings) {
    if (!["waiting", "offer", "pending"].includes(b.status)) continue;
    const t = index.get(b.trip);
    if (!open(t) || b.until <= now) {
      b.status = "expired";
      tell(
        d,
        b,
        "Срок заявки или ожидания истёк.",
        "Арыздын же күтүүнүн мөөнөтү бүттү.",
      );
    }
  }
  for (const b of d.bookings.filter((b) => b.status === "waiting")) {
    const t = index.get(b.trip),
      busy = taken(d, t);
    let seat = 1;
    while (seat <= t.capacity && busy.includes(seat)) seat++;
    if (seat > t.capacity) continue;
    Object.assign(b, {
      status: "offer",
      seat,
      until: Math.min(now + 900000, time(t.close)),
    });
    tell(
      d,
      b,
      "Свободно место №" + seat + ". Ответьте до " + local(b.until).slice(-5),
      "№" +
        seat +
        " орун бошоду. " +
        local(b.until).slice(-5) +
        " чейин жооп бериңиз.",
    );
  }
}
export function booking(d, a, p, u, s, photo) {
  const b = d.bookings.find((b) => b.id === p.booking);
  const t = d.trips.find((t) => t.id === (b?.trip || p.trip));
  ensure(t, "Рейс не найден");
  const driver = d.users.find((x) => x.id === t.driver);
  const mine = u?.id === t.driver;
  const owns =
    b && (s.tickets.includes(b.id) || (s.email && s.email === b.email));
  if (["book", "phone", "wait", "parcel"].includes(a)) {
    ensure(open(t), "Приём закрыт");
    const manual = a === "phone";
    ensure(manual ? mine : !!s.email && !u);
    const item = {
      id: id(),
      trip: t.id,
      name: required(p.name),
      phone: phone(p.phone),
      email: manual ? "" : s.email,
      lang: p.lang,
      stop: number(p.stop, 0, t.stops.length - 1),
      source: manual ? "phone" : "web",
      status: manual ? "ok" : "pending",
      created: Date.now(),
    };
    ensure(Number.isInteger(item.stop) && t.stops[item.stop]);
    if (!manual) item.until = Math.min(time(t.close), Date.now() + 7200000);
    const busy = taken(d, t);
    if (a === "parcel") {
      item.weight = number(p.weight, 0.1, t.limit);
      item.photo = required(photo);
    } else if (a === "wait") {
      ensure(busy.length === t.capacity, "Есть свободные места");
      ensure(
        !d.bookings.some(
          (x) =>
            x.trip === t.id &&
            x.email === s.email &&
            ["offer", "waiting"].includes(x.status),
        ),
        "Вы уже в очереди",
      );
      item.status = "waiting";
      delete item.until;
    } else {
      if (!manual) item.extra = phone(p.extra);
      const seat = number(p.seat, 1, t.capacity);
      ensure(
        Number.isInteger(seat) && !busy.includes(seat),
        "Место занято, выберите другое",
      );
      item.seat = seat;
    }
    d.bookings.push(item);
    if (!manual) {
      s.tickets.push(item.id);
      tell(
        d,
        item,
        a === "wait"
          ? "Вы в очереди."
          : "Заявка отправлена. Ожидайте решения водителя.",
        a === "wait"
          ? "Сиз кезектесиз."
          : "Арыз жөнөтүлдү. Айдоочунун жообун күтүңүз.",
      );
      if (a !== "wait")
        notice(
          d,
          driver,
          "Новая заявка на рейс в " + t.to,
          "Жаңы арыз · " + t.to,
        );
    }
    return { ticket: manual ? null : item.id };
  }
  ensure(b);
  if (a === "offer") {
    ensure(owns && open(t) && b.status === "offer" && b.until > Date.now());
    b.extra = phone(p.extra);
    b.status = "pending";
    b.until = Math.min(time(t.close), Date.now() + 7200000);
    notice(d, driver, "Заявка из очереди", "Кезектен арыз келди");
    tell(d, b, "Ожидайте решения водителя.", "Айдоочунун жообун күтүңүз.");
  } else if (a === "cancel") {
    ensure(
      (owns || (mine && b.source === "phone")) &&
        t.status === "open" &&
        time(t.start) > Date.now() &&
        (active(b) || b.status === "waiting"),
    );
    b.status = "cancelled";
    notice(d, driver, "Бронь отменена", "Бронь жокко чыгарылды");
  } else if (a === "decision") {
    ensure(mine && b.status === "pending" && open(t));
    b.status = p.accept ? "ok" : "rejected";
    b.reason = p.accept ? "" : clean(p.reason);
    tell(
      d,
      b,
      p.accept ? "Подтверждено." : "Отклонено. " + b.reason,
      p.accept ? "Ырасталды." : "Четке кагылды. " + b.reason,
    );
  } else if (a === "board") {
    ensure(
      mine &&
        b.status === "ok" &&
        !b.weight &&
        ["open", "moving"].includes(t.status),
    );
    b.board = p.present ? "yes" : "no";
  } else if (a === "called") {
    ensure(mine && b.alert?.event===p.event && !!p.event);
    b.alert.manual=true;b.called=true;
  } else if (a === "review") {
    ensure(
      owns &&
        t.status === "done" &&
        b.status === "ok" &&
        b.board === "yes" &&
        !b.weight,
    );
    ensure(
      !d.reviews.some((r) => r.trip === t.id && r.email === b.email),
      "Отзыв уже опубликован",
    );
    const stars = number(p.stars, 1, 5);
    ensure(Number.isInteger(stars));
    d.reviews.push({
      id: id(),
      driver: t.driver,
      trip: t.id,
      email: b.email,
      stars,
      body: clean(p.body, 1000),
      date: local().slice(0, 10),
    });
  } else ensure(false);
  return {};
}
