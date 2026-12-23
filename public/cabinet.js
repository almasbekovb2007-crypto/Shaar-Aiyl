let tab = "trips",
  watch = null;
function stopGeo() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null;
}
function login() {
  const title = tr("Вход в кабинет", "Кабинетке кирүү");
  modal(
    title,
    `<p>${tr("Водители и администраторы входят по email. Пассажирам достаточно выбрать рейс.", "Айдоочулар жана администраторлор email менен киришет. Жүргүнчүлөр каттамды тандаса жетиштүү.")}</p>
 <form id="login">${field("Email", "email", "email")}${field(tr("Пароль", "Сырсөз"), "password", "password")}${submit(tr("Войти", "Кирүү"))}</form>
 <div class="row split">${btn(tr("Регистрация водителя", "Айдоочуну каттоо"), "register", "soft")}${btn(tr("Забыли пароль?", "Сырсөздү унуттуңузбу?"), "reset", "plain")}</div>
 ${D.googleReady ? '<a class="soft" href="/auth/google">' + tr("Войти через Google · для водителей", "Google аркылуу кирүү · айдоочулар") + "</a>" : "<small>" + tr("Вход водителей через Google пока не настроен", "Google аркылуу кирүү азырынча туташтырылган эмес") + "</small>"}
 `,
  );
}
async function enter() {
  await load();
  tab = D.user.role === "admin" ? "checks" : "trips";
  actions.nav("cab");
}
function register() {
  const u = D.user || {};
  modal(
    tr("Анкета водителя", "Айдоочу анкетасы"),
    `<form id="register">
 ${field(tr("ФИО", "Толук аты-жөнү"), "name", "text", u.name)}
 ${field(tr("Публичный номер телефона", "Ачык телефон номери"), "phone", "tel", u.phone)}
 ${field(tr("Марка и модель", "Маркасы жана модели"), "car", "text", u.car)}
 <div class="pair">${field(tr("Госномер", "Номери"), "plate", "text", u.plate)}${field(tr("Цвет", "Түсү"), "color", "text", u.color)}</div>
 ${field(tr("Пассажирских мест", "Орундардын саны"), "capacity", "number", u.capacity || 18, 'min="1" max="35" required')}
 <small>${tr("Sprinter · 18 пассажирских мест + водитель", "Sprinter · 18 орун жана айдоочу")}</small>
 ${photoField(tr("Фото машины с госномером", "Номери менен унаанын сүрөтү"))}
 <p class="note">${tr("Администратор свяжется для проверки документов. Не загружайте фото паспорта.", "Администратор документтерди текшерүү үчүн байланышат. Паспорттун сүрөтүн жүктөбөңүз.")}</p>
 ${u.id ? "" : D.googleSignup ? esc(D.email) : verification() + field(tr("Пароль от 8 символов", "Сырсөз 8 белгиден баштап"), "password", "password", "", 'required minlength="8"')}
 ${submit(tr("Отправить на проверку", "Текшерүүгө жөнөтүү"))}</form>`,
  );
}
function cabinet() {
  const u = D.user,
    admin = u.role === "admin";
  if (!admin && u.state !== "approved") {
    main.innerHTML = `<section class="wrap narrow"><h1>${esc(u.name)}</h1><div class="panel stack">${badge(u.state)}<p>${esc(u.reason) || tr("Ожидайте звонка администратора для проверки документов.", "Документтерди текшерүү үчүн чалууну күтүңүз.")}</p>${u.state === "rejected" ? btn(tr("Исправить анкету", "Анкетаны оңдоо"), "register", "primary") : btn(tr("Обновить", "Жаңылоо"), "refresh")}</div></section>`;
    return;
  }
  if (admin && tab === "trips") tab = "checks";
  const list = D.trips
    .filter((t) => t.driver === u.id)
    .sort((a, b) => a.start.localeCompare(b.start));
  const attention = D.bookings.filter((b) => b.status === "pending").length;
  const tabs = admin
    ? [
        ["checks", tr("Анкеты", "Анкеталар")],
        ["reviews", tr("Отзывы", "Пикирлер")],
      ]
    : [
        ["trips", tr("Мои рейсы", "Каттамдарым")],
        ["requests", tr("Заявки", "Арыздар") + " · " + attention],
        ["history", tr("Архив", "Архив")],
        ["notices", tr("Уведомления", "Билдирүүлөр")],
      ];
  const active = list.filter(
    (t) => t.status === "moving" || (t.status === "open" && t.end > D.now),
  );
  const pendingCount = D.drivers.filter((x) => x.state === "pending").length;
  const metrics = admin
    ? [
        [tr("На проверке", "Текшерүүдө"), pendingCount, "clipboard-list"],
        [
          tr("Водители", "Айдоочулар"),
          D.drivers.filter((x) => x.state === "approved").length,
          "user-check",
        ],
        [
          tr("Рейсы в продаже", "Ачык каттамдар"),
          D.trips.filter((t) => t.open).length,
          "bus-front",
        ],
      ]
    : [
        [
          tr("Сегодня", "Бүгүн"),
          active.filter((t) => t.start.startsWith(day(0))).length,
          "calendar-days",
        ],
        [tr("Новые заявки", "Жаңы арыздар"), attention, "bell"],
        [
          tr("Ближайший рейс", "Кийинки каттам"),
          active[0]?.start.slice(-5) || "—",
          "clock-3",
        ],
      ];
  const visible =
    tab === "history"
      ? list.filter((t) => !active.includes(t)).reverse()
      : tab === "requests"
        ? list.filter((t) =>
            D.bookings.some((b) => b.trip === t.id && b.status === "pending"),
          )
        : active;
  main.innerHTML = `<section class="wrap narrow">
 <div class="row split"><div><small>${admin ? tr("Администратор", "Администратор") : tr("Кабинет водителя", "Айдоочу кабинети")}</small><h1>${esc(u.name)}</h1></div>${admin ? "" : btn(tr("Создать рейс", "Каттам түзүү"), "create", "primary", "", "plus")}</div>
 ${!admin ? `<p>${esc(u.car)} · ${esc(u.plate)} · ${u.capacity} ${tr("мест", "орун")} ${rating(u.id)}</p>` : ""}
 <div class="metrics">${metrics.map(([title, value, icon]) => `<div><span>${ic(icon, 17)} ${title}</span><b>${value}</b></div>`).join("")}</div>
 <div class="tabs">${tabs.map(([key, name]) => btn(name, "tab", tab === key ? "on" : "outline", key)).join("")}</div>
 ${
   admin
     ? adminView()
     : tab === "notices"
       ? D.notices
           .map(
             (n) =>
               `<div class="panel"><small>${stamp(n.date)}</small><p>${esc(n.body)}</p></div>`,
           )
           .join("") || tr("Пока нет уведомлений", "Билдирүүлөр жок")
       : visible
           .map((t, i) => {
             const rows = D.bookings.filter((b) => b.trip === t.id),
               count = rows.filter((b) => b.status === "pending").length;
             const group =
               i === 0 ||
               visible[i - 1].start.slice(0, 10) !== t.start.slice(0, 10);
             return `${group ? `<h3 class="dategroup">${date(t.start)}</h3>` : ""}<article class="panel stack"><div class="row split"><h3>${route(t)}</h3>${badge(t.status)}</div><b>${stamp(t.start)} · ${t.price} сом</b>
 <p>${tr("Свободно", "Бош")} ${t.capacity - t.busy.length}/${t.capacity} · ${tr("Посылки", "Жүктөр")} ${rows.filter((b) => b.weight && b.status === "ok").length} · ${tr("Новые заявки", "Жаңы арыздар")} ${count}</p>
 <div class="row">${btn(tr("Открыть рейс", "Каттамды ачуу"), "manage", "primary", t.id)}${btn(tr("Повторить", "Кайталоо"), "create", "soft", t.id, "copy-plus")}${t.open ? btn("WhatsApp", "whatsapp", "outline", t.id, "share-2") : ""}</div></article>`;
           })
           .join("") ||
         `<div class="panel empty">${tr("Здесь пока пусто", "Азырынча бош")}</div>`
 }</section>`;
}
function adminView() {
  if (tab === "reviews")
    return (
      D.reviews
        .filter((r) => r.body)
        .map(
          (r) =>
            `<div class="panel stack"><b>${esc(person(r.driver).name)} · ★ ${r.stars}</b><p>${esc(r.body)}</p>${btn(tr("Скрыть с указанием причины", "Себеп менен жашыруу"), "hide", "danger", r.id)}</div>`,
        )
        .join("") || tr("Нет отзывов", "Пикирлер жок")
    );
  return (
    D.drivers
      .slice()
      .sort(
        (a, b) => Number(b.state === "pending") - Number(a.state === "pending"),
      )
      .map(
        (v) => `<article class="panel stack">
 <div class="row split"><h3>${esc(v.name)}</h3>${badge(v.state)}</div>
 <p>${esc(v.car)} · ${esc(v.color)} · ${esc(v.plate)} · ${v.capacity} ${tr("мест", "орун")}</p>
 <div class="row">${tel(v.phone)} ${esc(v.email)}</div>${photoView(v.photo)}
 ${v.reason ? `<p>${esc(v.reason)}</p>` : ""}
 ${v.state === "pending" ? `<p>${tr("Проверьте удостоверение водителя и документы на машину по видеосвязи.", "Айдоочунун күбөлүгүн жана унаа документтерин видео аркылуу текшериңиз.")}</p><div class="row">${btn(tr("Одобрить", "Бекитүү"), "approve", "primary", v.id, "check")}${btn(tr("Отклонить", "Баш тартуу"), "deny", "danger", v.id)}</div>` : ""}</article>`,
      )
      .join("") || tr("Нет анкет", "Анкеталар жок")
  );
}
async function update(a, p, back) {
  await api(a, p);
  await load();
  close();
  render();
  if (back) manage(back);
}
Object.assign(actions, {
  login,
  register,
  tab: (v) => {
    tab = v;
    render();
  },
  reset: () =>
    modal(
      tr("Новый пароль", "Жаңы сырсөз"),
      `<form id="reset">${verification()}${field(tr("Новый пароль", "Жаңы сырсөз"), "password", "password", "", 'required minlength="8"')}${submit(tr("Сохранить", "Сактоо"))}</form>`,
    ),
  approve: (driver) => {
    if (confirm(tr("Документы проверены?", "Документтер текшерилдиби?")))
      return update("verify", { driver, accept: true });
  },
  deny: (driver) => {
    const reason = prompt(tr("Причина отказа", "Баш тартуунун себеби"));
    if (reason !== null) return update("verify", { driver, reason });
  },
  hide: (review) => {
    const reason = prompt(tr("Причина скрытия", "Жашыруунун себеби"));
    if (reason !== null) return update("moderate", { review, reason });
  },
});
forms.login = async (p) => {
  await api("login", p);
  await enter();
};
forms.reset = async (p) => {
  await api("reset", p);
  login();
};
forms.register = async (p) => {
  if (!D.user && !D.googleSignup) await verify(p);
  await api(
    D.user ? "resubmit" : "register",
    { ...p, photo: undefined },
    p.photo,
  );
  await enter();
};
