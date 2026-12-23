function searchPage() {
  const towns = [...new Set(D.trips.flatMap((t) => [t.from, t.to]))];
  if (!f.date) {
    const next = D.trips
      .filter((t) => t.open)
      .sort((a, b) => a.start.localeCompare(b.start))[0];
    f = {
      from: next?.from || "",
      to: next?.to || "",
      date: next?.start.slice(0, 10) || day(0),
      sort: "time",
    };
  }
  const loc = (key, label, icon) =>
    `<label class="destination">${ic(icon, 21)}<span>${label}<select name="${key}">${opt("", tr("Все пункты", "Бардыгы"), f[key])}${towns.map((t) => opt(t, t, f[key])).join("")}</select></span></label>`;
  main.innerHTML = `<section class="wrap"><div class="hero"><h1>${tr("Из города в село<br>и обратно", "Шаардан айылга<br>жана кайра")}</h1><p>${tr("Бронируйте места и отправляйте посылки<br>по Кыргызстану", "Кыргызстан боюнча орун ээлеп,<br>жүк жөнөтүңүз")}</p></div>
 <div class="finder">
 <div class="modes">${btn(tr("Поездка", "Сапар"), "mode", mode === "book" ? "on" : "", "book", "bus-front")}${btn(tr("Посылка", "Жүк"), "mode", mode === "parcel" ? "on" : "", "parcel", "package")}</div>
 <form id="search" class="searchrow"><div class="towns">${loc("from", tr("Откуда", "Кайдан"), "circle-dot")}${btn(ic("arrow-left-right", 17), "swap", "swap")}${loc("to", tr("Куда", "Кайда"), "map-pin")}</div>
 <label class="destination when">${ic("calendar-days", 21)}<span>${tr("Дата поездки", "Сапар күнү")}<b>${f.date === day(0) ? tr("Сегодня, ", "Бүгүн, ") : f.date === day(1) ? tr("Завтра, ", "Эртең, ") : ""}${date(f.date)}</b></span><input aria-label="Дата" type="date" required min="${day(0)}" name="date" value="${f.date}"></label>
 ${submit(tr("Найти рейсы", "Издөө"), "search")}</form></div>
 <div id="results"></div></section>`;
  $("#search").onchange = () => {
    Object.assign(f, Object.fromEntries(new FormData($("#search"))));
    if (f.date) searchPage();
    icons();
  };
  results();
}
function results() {
  const routes = D.trips.filter(
    (t) =>
      t.open &&
      (!f.from || t.from === f.from) &&
      (!f.to || t.to === f.to) &&
      (mode === "book" || t.limit > 0) &&
      (!f.price || t.price <= Number(f.price)) &&
      (!f.free || t.busy.length < t.capacity) &&
      (!f.weight || t.limit >= Number(f.weight)) &&
      (!f.stop ||
        t.stops.some((x) =>
          x.name.toLowerCase().includes(f.stop.toLowerCase()),
        )),
  );
  const trips = routes
    .filter((t) => t.start.slice(0, 10) === f.date)
    .sort((a, b) =>
      f.sort === "price" ? a.price - b.price : a.start.localeCompare(b.start),
    );
  const next = routes
    .map((t) => t.start.slice(0, 10))
    .filter((d) => d > f.date)
    .sort()[0];
  $("#results").innerHTML =
    `<div class="row split resultsbar"><h2>${tr("Доступные рейсы", "Жеткиликтүү каттамдар")} <small>${trips.length}</small></h2><div class="row">${btn(f.sort === "price" ? tr("По цене", "Баасы") : tr("По времени", "Убактысы"), "sort", "plain", "", "arrow-up-down")}${btn(tr("Фильтры", "Чыпкалар") + (f.price || f.stop || f.free || f.weight ? " •" : ""), "filter", "outline", "", "sliders-horizontal")}</div></div>
 ${trips.map(card).join("") || `<div class="panel empty">${ic("calendar-search", 34)}<h3>${tr("На эту дату рейсов нет", "Бул күнү каттам жок")}</h3>${next ? btn(date(next), "next", "primary", next) : btn(tr("Сбросить фильтры", "Чыпканы тазалоо"), "clear")}</div>`}`;
  icons();
}
function card(t) {
  const u = person(t.driver),
    free = t.capacity - t.busy.length,
    duration = (Date.parse(t.end + "Z") - Date.parse(t.start + "Z")) / 60000;
  return `<article class="ride"><div class="routegrid"><div><strong>${t.start.slice(-5)}</strong><b>${esc(t.from)}</b><small>${esc(t.stops[0].name)}</small></div>
 <div class="path"><small>${Math.floor(duration / 60)} ${tr("ч", "с")} ${duration % 60 ? (duration % 60) + " мин" : ""}</small><div><i></i>${ic("bus-front", 20)}<i></i></div></div><div><strong>${t.end.slice(-5)}</strong><b>${esc(t.to)}</b><small>${date(t.end)}</small></div></div>
 <div class="driverinfo"><div class="row">${ic("user-round", 19)}<b>${esc(u.name.split(" ")[0])}</b>${rating(t.driver)}</div><span>${ic("bus-front", 18)}${esc(u.car)}</span><span class="free">${ic(mode === "parcel" ? "package" : "armchair", 18)}${mode === "parcel" ? tr("До ", "Чейин ") + t.limit + " кг" : free ? tr("Свободно мест", "Бош орун") + " · " + free : tr("Лист ожидания", "Кезек")}</span></div>
 <div class="fare"><strong>${mode === "parcel" ? tr("По договорённости", "Келишим боюнча") : t.price + " сом"}</strong>${btn(tr("Выбрать", "Тандоо") + ic("chevron-right", 17), "details", "primary", t.id)}</div></article>`;
}
Object.assign(actions, {
  swap: () => {
    [f.from, f.to] = [f.to, f.from];
    render();
  },
  mode: (v) => {
    mode = v;
    delete f.weight;
    delete f.price;
    delete f.free;
    render();
  },
  sort: () => {
    f.sort = f.sort === "time" ? "price" : "time";
    results();
  },
  next: (v) => {
    f.date = v;
    render();
  },
  filter: () =>
    modal(
      tr("Фильтры", "Чыпкалар"),
      `<form id="filters">${mode === "book" ? field(tr("Цена до, сом", "Баасы, сом"), "price", "number", f.price, 'min="1"') + `<label class="row"><input name="free" type="checkbox" ${f.free ? "checked" : ""}>${tr("Только со свободными местами", "Бош орундар гана")}</label>` : field(tr("Вес посылки, кг", "Жүктүн салмагы, кг"), "weight", "number", f.weight, 'min="0.1" step="0.1"')}${field(tr("Остановка", "Аялдама"), "stop", "text", f.stop, "")}${submit(tr("Применить", "Колдонуу"))}${btn(tr("Сбросить", "Тазалоо"), "clear")}</form>`,
    ),
  clear: () => {
    f = {};
    close();
    render();
  },
});
forms.search = async (p) => {
  Object.assign(f, p);
  await load();
  render();
  $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
};
forms.filters = (p) => {
  f = { ...f, free: false, ...p };
  close();
  render();
};
