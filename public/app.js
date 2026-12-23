const $ = (s) => document.querySelector(s),
  main = $("main"),
  dialog = $("dialog"),
  inside = $("#inside");
let D,
  lang = localStorage.lang === "ky" ? "ky" : "ru",
  page = "search",
  mode = "book",
  f = {},
  current = "",
  timer,
  pending = false;
const q = new URLSearchParams(location.search);
if (q.get("lang") === "ky") lang = "ky";
const tr = (ru, ky) => (lang === "ky" ? ky : ru);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const ic = (n, size = 19) =>
  `<i data-lucide="${n}" width="${size}" height="${size}"></i>`;
function icons() {
  lucide.createIcons({ attrs: { "stroke-width": 1.85 } });
}
const btn = (label, action, cls = "soft", v = "", icon = "") =>
  `<button type="button" class="${cls}" data-act="${action}" data-v="${esc(v)}">${icon ? ic(icon) : ""}${label}</button>`;
const submit = (title, icon = "") =>
  `<button class="primary" type="submit">${icon ? ic(icon) : ""}${title}</button>`;
const field = (label, key, type = "text", value = "", attrs = "required") =>
  `<label>${label}<input type="${type}" name="${key}" value="${esc(value)}" ${attrs}></label>`;
const opt = (value, text, sel) =>
  `<option value="${esc(value)}" ${value === sel ? "selected" : ""}>${esc(text)}</option>`;
const tel = (n) =>
  `<a class="soft" href="tel:${esc(n)}">${ic("phone", 16)}${esc(n)}</a>`;
const trip = (id) => D.trips.find((t) => t.id === id),
  person = (id) => D.drivers.find((d) => d.id === id) || D.user;
const route = (t) => esc(t.from) + " → " + esc(t.to);
const date = (d) =>
  new Date(d.slice(0, 10) + "T12:00").toLocaleDateString(
    lang === "ky" ? "ky-KG" : "ru-RU",
    { day: "numeric", month: "long" },
  );
const stamp = (s) => date(s) + ", " + s.slice(11, 16);
const clock = (t, stop) =>
  new Date(Date.parse(t.start + "Z") + stop.offset * 60000)
    .toISOString()
    .slice(11, 16);
const day = (n) =>
  new Date(Date.parse(D.now + "Z") + 86400000 * n).toISOString().slice(0, 10);
const reviews = (id) => D.reviews.filter((r) => r.driver === id);
function rating(id) {
  const a = reviews(id);
  return a.length
    ? `<span class="rating">${ic("star", 15)} ${(a.reduce((v, x) => v + x.stars, 0) / a.length).toFixed(1)}</span>`
    : "";
}
function toast(msg) {
  (dialog.open ? dialog : document.body).append($("#toast"));
  $("#toast").textContent = msg;
  $("#toast").className = "show";
  clearTimeout(timer);
  timer = setTimeout(() => ($("#toast").className = ""), 3900);
}
function modal(title, html) {
  inside.innerHTML = `<div class="row split"><h2>${title}</h2>${btn(ic("x"), "close", "plain square")}</div>${html}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  icons();
}
function close() {
  dialog.close();
  inside.innerHTML = "";
  current = "";
}
async function load(ticket = "") {
  const r = await fetch(
    "/api/state" + (ticket ? "?ticket=" + encodeURIComponent(ticket) : ""),
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error);
  D = data;
}
async function api(action, data = {}, photo) {
  const body = new FormData();
  body.append("payload", JSON.stringify({ ...data, action, lang }));
  if (photo?.size) body.append("photo", photo);
  const res = await fetch("/api/action", {
    method: "POST",
    headers: { "X-Shaar": "1" },
    body,
  });
  const result = await res.json();
  if (result.error || !res.ok) throw Error(result.error || "Ошибка");
  return result;
}
function render() {
  document.documentElement.lang = lang;
  const nav = (key, ru, ky, icon) =>
    btn(tr(ru, ky), "nav", "nav " + (page === key ? "active" : ""), key, icon);
  const u = D.user;
  $("header").innerHTML =
    `<div class="wrap bar"><button class="brand" data-act="home"><img width="38" src="/logo.svg" alt="">Шаар<span>&</span>Айыл</button><nav>${nav("search", "Найти рейс", "Каттам издөө", "search")}${u ? nav("cab", u.role === "admin" ? "Проверка" : "Мои рейсы", u.role === "admin" ? "Текшерүү" : "Каттамдарым", "layout-dashboard") : nav("tickets", "Мои брони", "Брондорум", "ticket")}${nav("help", "Помощь", "Жардам", "circle-help")}</nav><div class="row">${btn(lang === "ru" ? "РУ" : "КЫ", "lang", "plain", "", "globe")}${btn(u ? esc(u.name.split(" ")[0]) : tr("Войти", "Кирүү"), u ? "account" : "login", "outline", "", "user-round")}</div></div>`;
  $("footer").innerHTML =
    `<div class="wrap row split"><span>© Шаар&Айыл · Кыргызстан </span>${!u ? btn(tr("Водителям", "Айдоочуларга"), "login", "plain", "", "bus-front") : btn(tr("Выйти", "Чыгуу"), "logout", "plain")}</div>`;
  if (page === "search") searchPage();
  if (page === "tickets") tickets();
  if (page === "cab" && u) cabinet();
  if (page === "help") help();
  icons();
}
function help() {
  const faq = [
    [
      "Как забронировать место?",
      "Откройте рейс, выберите кресло и остановку, подтвердите почту. Дождитесь решения водителя в разделе «Мои брони».",
      "Кантип орун ээлейм?",
      "Каттамды, орунду жана аялдаманы тандап, почтаңызды ырастаңыз. «Брондорум» бөлүмүндө айдоочунун жообун күтүңүз.",
    ],
    [
      "Как отправить посылку?",
      "Выберите «Посылка», проверьте допустимый вес и приложите фото. Передайте посылку на выбранной остановке.",
      "Кантип жүк жөнөтөм?",
      "«Жүк» тандап, салмагын текшерип, сүрөт кошуңуз. Жүктү тандаган аялдамада бериңиз.",
    ],
    [
      "Как оплатить поездку?",
      "Оплата напрямую водителю. Для брони по телефону позвоните по номеру в карточке рейса.",
      "Кантип төлөйм?",
      "Айдоочуга түз төлөйсүз. Телефон аркылуу ээлөө үчүн айдоочуга чалыңыз.",
    ],
    [
      "Где моя маршрутка?",
      "После подтверждения откройте бронь. Когда водитель включит геолокацию, на карте появится его последняя позиция.",
      "Маршруткам кайда?",
      "Бронду ачыңыз. Айдоочу жайгашкан жерин бөлүшкөндө картадан көрөсүз.",
    ],
  ];
  main.innerHTML = `<section class="wrap narrow"><h1>${tr("Помощь", "Жардам")}</h1>${faq.map((x) => `<details class="panel"><summary>${tr(x[0], x[2])}</summary><p>${tr(x[1], x[3])}</p></details>`).join("")}${btn(tr("Стать водителем", "Айдоочу болуу"), "login", "primary")}</section>`;
}
const actions = {
  close,
  home: () => actions.nav("search"),
  nav: (v) => {
    page = v;
    close();
    history.replaceState({}, "", "/");
    render();
    window.scrollTo(0, 0);
  },
  lang: () => {
    localStorage.lang = lang = lang === "ru" ? "ky" : "ru";
    render();
  },
  logout: async () => {
    if (sharing)
      await api("location", { trip: sharing, off: true }).catch(() => {});
    sharing = "";
    stopGeo();
    await api("logout");
    await load();
    actions.home();
  },
  account: () =>
    modal(
      esc(D.user.name),
      `<p>${esc(D.user.email)}</p>${btn(tr("Кабинет", "Башкаруу"), "nav", "primary", "cab")} ${btn(tr("Выйти", "Чыгуу"), "logout", "soft")}`,
    ),
};
const forms = {};
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b || b.disabled) return;
  e.preventDefault();
  try {
    b.disabled = true;
    await actions[b.dataset.act](b.dataset.v, b);
  } catch (err) {
    toast(err.message);
    console.error(err);
  } finally {
    b.disabled = false;
  }
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (pending) return;
  pending = true;
  const form = e.target,
    data = Object.fromEntries(new FormData(form));
  try {
    await forms[form.id](data, form);
  } catch (err) {
    toast(err.message);
    console.error(err);
  } finally {
    pending = false;
  }
});
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) close();
});
dialog.addEventListener("cancel", () => {
  current = "";
});
window.addEventListener("DOMContentLoaded", async () => {
  try {
    await load(q.get("ticket"));
    if (D.user) page = "cab";
    if (q.get("trip")) page = "search";
    if (q.get("ticket")) {
      page = "tickets";
      history.replaceState({}, "", "/");
    }
    render();
    if (q.get("trip")) details(q.get("trip"));
    if (q.get("driver") === "register" && D.googleSignup) actions.register();
    if (q.get("driver") === "error")
      toast(
        tr(
          "Google не подтвердил вход водителя. Попробуйте войти по паролю.",
          "Google аркылуу кирүү ишке ашкан жок.",
        ),
      );
    if (q.has("driver")) history.replaceState({}, "", "/");
    if (q.get("ticket")) ticket(D.ticket);
    setInterval(async () => {
      if (document.hidden || pending) return;
      try {
        const n = D.notices[0]?.id;
        await load();
        if (n !== D.notices[0]?.id && D.notices.length)
          toast(D.notices[0].body);
        if (dialog.open && current.startsWith("ticket:"))
          ticket(current.slice(7), true);
        if (!dialog.open && ["tickets", "cab"].includes(page)) render();
      } catch {}
    }, 15000);
  } catch (e) {
    toast(e.message);
    console.error(e);
  }
});
