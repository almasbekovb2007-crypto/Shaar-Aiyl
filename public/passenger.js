const statusText = (k) =>
  ({
    ok: tr("Подтверждено", "Ырасталды"),
    pending: tr("На проверке", "Кароо жүрүүдө"),
    waiting: tr("В очереди", "Кезекте"),
    offer: tr("Есть место", "Орун бар"),
    rejected: tr("Отклонено", "Четке кагылды"),
    cancelled: tr("Отменено", "Жокко чыгарылды"),
    expired: tr("Срок истёк", "Мөөнөтү бүттү"),
    open: tr("Опубликован", "Жарыяланды"),
    moving: tr("В пути", "Жолдо"),
    done: tr("Завершён", "Аяктады"),
    approved: tr("Одобрено", "Бекитилди"),
  })[k] || k;
const badge = (k) => `<span class="tag">${statusText(k)}</span>`;
const photoField = (label) =>
  `<label>${label}<input required name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label><small>JPG, PNG, WebP · ≤ 10 МБ</small>`;
const photoView = (file) =>
  file
    ? `<a href="/api/photo/${file}" target="_blank" rel="noopener"><img alt="Фото" class="photo" src="/api/photo/${file}"></a>`
    : "";
const extraPhone = () =>
  field(tr("Дополнительный телефон", "Кошумча телефон"), "extra", "tel");
const shareButtons = (t) =>
  `<div class="row">${btn("WhatsApp", "whatsapp", "soft", t.id, "share-2")}${btn(tr("Скопировать ссылку", "Шилтемени көчүрүү"), "copy", "plain", t.id, "link")}</div>`;
const linkTo = (t) => location.origin + "/?trip=" + t.id + "&lang=" + lang;
function addMap(points, select) {
  const el = $("#map");
  if (!el || !window.L) return;
  const map = L.map(el, { scrollWheelZoom: false }).setView(
    [42.8746, 74.57],
    12,
  );
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution:
      '© <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  })
    .on("tileerror", () => {
      if (!el.nextElementSibling?.classList.contains("maphelp")) {
        const hint = document.createElement("p");
        hint.className = "maphelp";
        hint.textContent = tr(
          "Карта недоступна. Используйте список остановок или координаты.",
          "Карта жеткиликсиз. Тизмени же координаттарды колдонуңуз.",
        );
        el.after(hint);
      }
    })
    .addTo(map);
  const markers = points.map((p) =>
    L.marker([p.lat, p.lng])
      .addTo(map)
      .bindTooltip(document.createTextNode(p.name || "GPS")),
  );
  if (markers.length)
    map.fitBounds(L.featureGroup(markers).getBounds(), {
      padding: [25, 25],
      maxZoom: 15,
    });
  if (select) map.on("click", (e) => select(e.latlng, map));
  return map;
}
function seats(t, edit = false) {
  const sprinter = t.capacity === 18;
  const rows = sprinter
    ? [
        [0, null, 1, 2],
        [3, 4, 5, null],
        [6, 7, null, 8],
        [9, 10, null, 11],
        [12, 13, null, 14],
        [15, 16, 17, 18],
      ]
    : Array.from({ length: Math.ceil(t.capacity / 4) }, (_, i) =>
        [1, 2, null, 3, 4].map((n) => n && 4 * i + n),
      );
  const label = tr("Водитель", "Айдоочу");
  return (
    '<div class="seats ' +
    (sprinter ? "sprinter" : "standard") +
    '">' +
    (sprinter ? "" : "<span>" + label + "</span>") +
    rows
      .map((row) =>
        row
          .map((n) => {
            if (n === 0)
              return (
                '<div class="wheel" aria-label="' +
                label +
                '">' +
                ic("circle-user", 21) +
                "<small>" +
                label +
                "</small></div>"
              );
            if (n === null || n > t.capacity) return "<div></div>";
            return (
              '<button type="button" data-act="' +
              (edit ? "block" : "seat") +
              '" data-v="' +
              n +
              '" class="' +
              (edit && t.blocked.includes(n) ? "blocked" : "") +
              '" aria-label="' +
              tr("Место ", "Орун ") +
              n +
              '" ' +
              (!edit && t.busy.includes(n) ? "disabled" : "") +
              ">" +
              n +
              "</button>"
            );
          })
          .join(""),
      )
      .join("") +
    "</div>"
  );
}
function details(id) {
  const t = trip(id);
  if (!t)
    return modal(
      tr("Рейс не найден", "Каттам табылган жок"),
      btn(tr("К поиску", "Издөө"), "home"),
    );
  const u = person(t.driver);
  modal(
    route(t),
    `<div class="row split"><b>${stamp(t.start)} – ${t.end.slice(-5)}</b><strong>${t.price} сом</strong></div>
 <div class="panel stack"><div class="row split"><b>${esc(u.name)} ${rating(u.id)}</b>${tel(u.phone)}</div><p>${esc(u.car)} · ${esc(u.color)} · ${esc(u.plate)}</p>
 <details><summary>${tr("Отзывы", "Пикирлер")} (${reviews(u.id).length})</summary>${reviews(
   u.id,
 )
   .filter((r) => r.body)
   .map((r) => `<p>★ ${r.stars} · ${esc(r.body)}</p>`)
   .join("")}</details></div>
 ${t.delay ? `<p class="note">${esc(t.delay)}</p>` : ""}
 ${t.stops.map((x) => `<div class="row">${ic("map-pin")}<b>${clock(t, x)}</b>${esc(x.name)}</div>`).join("")}
 <details id="showMap"><summary>${tr("Остановки на карте", "Картадагы аялдамалар")}</summary><div class="map" id="map"></div></details>
 ${t.open ? `<div class="row">${D.user ? btn(tr("В кабинет", "Кабинетке"), "nav", "primary", "cab") : btn(t.busy.length === t.capacity ? tr("Встать в очередь", "Кезекке туруу") : tr("Выбрать место", "Орун тандоо"), "reserve", mode === "book" || !t.limit ? "primary" : "soft", id, "armchair") + (t.limit ? btn(tr("Посылка до ", "Жүк ≤ ") + t.limit + " кг", "parcel", mode === "parcel" ? "primary" : "soft", id, "package") : "")}</div>` : `<p class="note">${tr("Приём закрыт", "Кабыл алуу жабык")} · ${statusText(t.status)} ${esc(t.reason)}</p>${btn(tr("Другие рейсы", "Башка каттамдар"), "similar", "soft", id)}`}
 ${shareButtons(t)}`,
  );
  $("#showMap").ontoggle = (e) => {
    if (e.target.open && !$("#map")._leaflet_id) addMap(t.stops);
  };
}
function verification() {
  return `<div class="stack verify">${field("Email", "email", "email", D.email || "")}${btn(tr("Получить код", "Код алуу"), "code", "soft", "", "mail")}<div class="codebox"></div></div>`;
}
async function verify(p) {
  if (!p.code) throw Error(tr("Сначала получите код", "Адегенде код алыңыз"));
  await api("confirm", { code: p.code });
  await load();
  if (D.email !== p.email.trim().toLowerCase())
    throw Error(tr("Проверьте email", "Почтаны текшериңиз"));
}
function reserve(id, kind) {
  const t = trip(id),
    manual = kind === "phone",
    parcel = kind === "parcel",
    wait = kind === "wait";
  modal(
    manual
      ? tr("Запись по телефону", "Телефон аркылуу")
      : parcel
        ? tr("Отправить посылку", "Жүк жөнөтүү")
        : wait
          ? tr("Лист ожидания", "Күтүү тизмеси")
          : tr("Бронирование", "Орун ээлөө"),
    `<p>${route(t)} · ${stamp(t.start)}</p>
 <form id="reservation">
 ${parcel ? field(tr("Вес, кг · максимум ", "Салмак, кг · эң көп ") + t.limit, "weight", "number", f.weight || "", `required min="0.1" step="0.1" max="${t.limit}"`) + photoField(tr("Фото посылки", "Жүктүн сүрөтү")) : wait ? `<div class="note">${tr("Это ещё не бронь. Когда место освободится, мы отправим письмо. На ответ даётся до 15 минут.", "Бул бронь эмес. Орун бошогондо кат жөнөтөбүз. Жооп берүүгө 15 мүнөткө чейин убакыт берилет.")}</div>` : `<div class="row split"><b>${tr("Выберите место", "Орун тандаңыз")}</b><span>${t.price} сом</span></div>${seats(t)}<center><small>${tr("Серые места заняты", "Боз орундар бош эмес")}</small></center><input type="hidden" name="seat">`}
 <label>${tr("Остановка", "Аялдама")}<select name="stop">${t.stops.map((x, i) => opt(i, clock(t, x) + " · " + x.name)).join("")}</select></label>
 ${field(manual ? tr("Имя", "Аты") : tr("ФИО", "Толук аты-жөнү"), "name")}
 ${field(tr("Телефон", "Телефон"), "phone", "tel")}
 ${kind === "book" ? extraPhone() : ""}
 ${!manual && !D.email ? verification() : !manual ? `<small>${esc(D.email)}</small>` : ""}
 <small>${tr("Контакты увидит водитель рейса. Оплата напрямую водителю.", "Байланыш маалыматын айдоочу көрөт. Төлөм айдоочуга берилет.")}</small>
 ${submit(manual ? tr("Забронировать", "Ээлөө") : wait ? tr("Встать в очередь", "Кезекке туруу") : tr("Отправить заявку", "Арыз жөнөтүү"))}</form>`,
  );
  forms.reservation = async (p, form) => {
    if (!parcel && !wait && !p.seat)
      throw Error(tr("Выберите кресло", "Орун тандаңыз"));
    if (!manual && !D.email) await verify(p);
    let result;
    try {
      result = await api(kind, { ...p, trip: id, photo: undefined }, p.photo);
    } catch (e) {
      await load();
      if (form.querySelector(".seats")) {
        form.querySelector(".seats").outerHTML = seats(trip(id));
        form.elements.seat.value = "";
        if (
          trip(id).busy.length === trip(id).capacity &&
          trip(id).open &&
          !manual
        ) {
          form.querySelector("[type=submit]").disabled = true;
          if (!form.querySelector("[data-act=joinWait]"))
            form.insertAdjacentHTML(
              "afterbegin",
              '<p class="note">' +
                tr(
                  "Последнее место уже заняли. Данные сохранены в форме.",
                  "Акыркы орун бош эмес.",
                ) +
                "</p>" +
                btn(
                  tr("Встать в очередь", "Кезекке туруу"),
                  "joinWait",
                  "primary",
                  id,
                ),
            );
          actions.joinWait = async () => {
            const result = await api("wait", {
              trip: id,
              name: p.name,
              phone: p.phone,
              stop: p.stop,
            });
            await load();
            page = "tickets";
            render();
            ticket(result.ticket);
          };
          dialog.scrollTop = 0;
        }
        icons();
      }
      throw e;
    }
    await load();
    close();
    if (manual) {
      render();
      manage(id);
      toast(tr("Место подтверждено", "Орун ырасталды"));
    } else {
      page = "tickets";
      render();
      ticket(result.ticket);
    }
  };
}
function tickets() {
  main.innerHTML = `<section class="wrap narrow"><div class="row split"><h1>${tr("Мои брони", "Брондорум")}</h1>${btn(tr("Обновить", "Жаңылоо"), "refresh", "outline", "", "refresh-cw")}</div>
 ${
   D.bookings
     .slice()
     .reverse()
     .map((b) => {
       const t = trip(b.trip);
       return `<div class="panel stack"><div class="row split"><h3>${route(t)}</h3>${badge(b.status)}</div><p>${stamp(t.start)} · ${esc(t.stops[b.stop].name)}</p>${btn(tr("Открыть", "Ачуу"), "ticket", "soft", b.id)}</div>`;
     })
     .join("") ||
   `<div class="panel empty">${ic("ticket", 32)}<h3>${tr("Здесь будут ваши брони", "Бул жерде брондоруңуз болот")}</h3>${btn(tr("Найти рейс", "Каттам издөө"), "home", "primary")}</div>`
 }
 ${D.email ? btn(tr("Выйти из ", "Чыгуу ") + esc(D.email), "logout") : btn(tr("Найти брони по email", "Email аркылуу табуу"), "recover", "outline", "", "mail")}</section>`;
}
function ticket(id, refresh = false) {
  const b = D.bookings.find((b) => b.id === id);
  if (!b) return toast(tr("Бронь не найдена", "Бронь табылган жок"));
  const t = trip(b.trip),
    u = person(t.driver),
    stop = t.stops[b.stop];
  if (refresh && inside.querySelector("form")) return;
  const scroll = dialog.scrollTop;
  current = "ticket:" + id;
  modal(
    route(t),
    `<div class="row split">${badge(b.status)}<b>${b.seat ? tr("Место №", "Орун №") + b.seat : b.weight ? b.weight + " кг" : "№ " + b.queue}</b></div>
 <div class="note">${date(t.start)} · <b>${clock(t, stop)} · ${esc(stop.name)}</b>${b.weight ? "" : " · " + t.price + " сом"}</div>
 ${b.status === "pending" || b.status === "offer" ? `<p>${tr("Ответ до", "Жооп берүү мөөнөтү")} ${new Date(b.until + 21600000).toISOString().slice(11, 16)} · ${tr("Поездка ещё не подтверждена", "Сапар ырастала элек")}</p>` : ""}
 ${b.reason || t.delay ? `<p>${esc(b.reason || t.delay)}</p>` : ""}
 ${preferences(b)}
 <p>${esc(b.name)} · ${esc(b.phone)}</p>${photoView(b.photo)}
 <div class="row">${esc(u.name)} ${tel(u.phone)}</div><p>${esc(u.car)} · ${esc(u.plate)}</p>
 ${b.status === "ok" && t.status !== "done" ? (t.geo ? `<p>${Date.now() - t.geo.at > 60000 ? tr("Сигнал потерян", "Байланыш үзүлдү") : tr("Обновлено", "Жаңыртылды")} · ${new Date(t.geo.at + 21600000).toISOString().slice(11, 19)}</p><div class="map" id="map"></div>` : `<p>${tr("Водитель пока не делится геолокацией", "Айдоочу геолокацияны бөлүшө элек")}</p>`) : ""}
 ${b.status === "offer" ? `<form id="offer">${extraPhone()}${submit(tr("Отправить заявку", "Арыз жөнөтүү"))}</form>` : ""}
 ${b.status === "ok" && t.status === "done" && b.board === "yes" && !D.reviews.some((r) => r.mine && r.trip === t.id) ? `<form id="review"><label>${tr("Оцените поездку", "Сапарды баалаңыз")}<select name="stars">${[5, 4, 3, 2, 1].map((n) => opt(n, "★".repeat(n))).join("")}</select></label>${field(tr("Отзыв", "Пикир"), "body", "text", "", 'maxlength="1000"')}${submit(tr("Опубликовать", "Жарыялоо"))}</form>` : ""}
 ${["pending", "ok", "waiting", "offer"].includes(b.status) && t.status === "open" && t.start > D.now ? btn(tr("Отменить заявку", "Арызды жокко чыгаруу"), "cancel", "danger", id) : ""}`,
  );
  if ($("#map")) addMap([t.geo, stop]);
  if (refresh) dialog.scrollTop = scroll;
  for (const a of ["offer", "review"])
    forms[a] = async (p) => {
      await api(a, { ...p, booking: id });
      await load();
      render();
      ticket(id);
    };
}
Object.assign(actions, {
  details: async (id) => {
    await load();
    details(id);
  },
  similar: (id) => {
    const t = trip(id);
    f = {
      from: t.from,
      to: t.to,
      date:
        D.trips
          .filter((x) => x.open && x.from === t.from && x.to === t.to)
          .map((x) => x.start.slice(0, 10))
          .sort()[0] || day(0),
    };
    actions.home();
  },
  whatsapp: (id) => {
    const t = trip(id);
    window.open(
      "https://wa.me/?text=" +
        encodeURIComponent(
          "Шаар&Айыл · " +
            t.from +
            " → " +
            t.to +
            " · " +
            stamp(t.start) +
            " · " +
            t.price +
            " сом · " +
            linkTo(t),
        ),
      "_blank",
      "noopener",
    );
  },
  copy: async (id) => {
    await navigator.clipboard.writeText(linkTo(trip(id)));
    toast(tr("Ссылка скопирована", "Шилтеме көчүрүлдү"));
  },
  reserve: (id) =>
    reserve(id, trip(id).busy.length === trip(id).capacity ? "wait" : "book"),
  parcel: (id) => reserve(id, "parcel"),
  seat: (n, b) => {
    inside.querySelector(".chosen")?.classList.remove("chosen");
    b.classList.add("chosen");
    inside.querySelector("[name=seat]").value = n;
  },
  code: async (v, b) => {
    const email = inside.querySelector("[name=email]");
    if (!email.reportValidity()) return;
    const r = await api("code", { email: email.value });
    email.readOnly = true;
    $(".codebox").innerHTML = field(
      tr("Код из письма", "Почтадагы код"),
      "code",
      "text",
      "",
      'required inputmode="numeric" maxlength="6"',
    );
    b.textContent = tr("Отправить повторно", "Кайра жөнөтүү");
    inside.querySelector("[name=code]").focus();
  },
  ticket,
  refresh: async () => {
    await load();
    render();
  },
  recover: () =>
    modal(
      tr("Мои брони", "Брондорум"),
      `<form id="recover">${verification()}${submit(tr("Открыть", "Ачуу"))}</form>`,
    ),
  cancel: async (id) => {
    if (confirm(tr("Отменить заявку?", "Арызды жокко чыгарасызбы?"))) {
      await api("cancel", { booking: id });
      await load();
      close();
      render();
    }
  },
});
forms.recover = async (p) => {
  await verify(p);
  close();
  render();
};
