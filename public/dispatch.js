let picker,
  stopPoints = [],
  sharing = "";
function addStop(point) {
  const row = document.createElement("div");
  row.className = "stack note stop";
  row.innerHTML = `<div class="row split"><b>${tr("Остановка", "Аялдама")}</b>${btn(ic("trash-2"), "removeStop", "plain")}</div>
 <label>${tr("Название и ориентир", "Аты жана белгиси")}<input required class="stopName" value="${esc(point.name)}"></label>
 <label>${tr("Минут после отправления", "Жөнөгөндөн кийинки мүнөт")}<input required type="number" class="offset" min="0" value="${point.offset ?? stopPoints.length * 10}"></label>
 <div class="pair"><label>${tr("Широта", "Кеңдик")}<input class="lat" required type="number" step="any" min="-90" max="90" value="${point.lat ?? ""}"></label>
 <label>${tr("Долгота", "Узундук")}<input class="lng" required type="number" step="any" min="-180" max="180" value="${point.lng ?? ""}"></label></div>`;
  $("#stops").append(row);
  const pin =
    picker && point.lat ? L.marker([point.lat, point.lng]).addTo(picker) : null;
  stopPoints.push({ row, pin });
  icons();
}
function create(id) {
  const old = trip(id) || {},
    start = day(1) + "T" + (old.start?.slice(-5) || "07:30");
  const shift = (min) =>
    new Date(Date.parse(start + "Z") + min * 60000).toISOString().slice(0, 16);
  const diff = (key, n) =>
    old.id
      ? (Date.parse(old[key] + "Z") - Date.parse(old.start + "Z")) / 60000
      : n;
  stopPoints = [];
  picker = null;
  modal(
    id
      ? tr("Повторить рейс", "Каттамды кайталоо")
      : tr("Новый рейс", "Жаңы каттам"),
    `<form id="publish">
 <div class="pair">${field(tr("Откуда", "Кайдан"), "from", "text", old.from || "Бишкек")}${field(tr("Куда", "Кайда"), "to", "text", old.to)}</div>
 ${field(tr("Отправление · Бишкек", "Жөнөө · Бишкек"), "start", "datetime-local", start)}
 ${field(tr("Прибытие", "Келүү"), "end", "datetime-local", shift(diff("end", 180)))}
 ${field(tr("Приём заявок до", "Арыз кабыл алуу мөөнөтү"), "close", "datetime-local", shift(diff("close", 0)))}
 <div class="pair">${field(tr("Цена, сом", "Баасы, сом"), "price", "number", old.price || 500, 'min="1" required')}${field(tr("Посылка до, кг", "Жүк чеги, кг"), "limit", "number", old.limit ?? 0, 'min="0" step="0.1" required')}</div>
 <small>${tr("0 кг — без посылок", "0 кг — жүк алынбайт")}</small>
 <h3>${tr("Точки посадки", "Аялдамалар")}</h3>
 <p>${tr("Нажмите на карту по порядку остановок или введите координаты. Первая остановка — 0 минут.", "Картадан аялдамаларды кезеги менен тандаңыз же координаттарды жазыңыз. Биринчиси — 0 мүнөт.")}</p>
 <div class="map" id="map"></div><div class="stack" id="stops"></div>${btn(tr("Ввести вручную", "Кол менен киргизүү"), "addStop", "soft", "", "plus")}
 <details><summary>${tr("Закрыть места в салоне", "Орундарды жабуу")}</summary><p>${tr("Нажмите на недоступные кресла", "Жабык орундарды басыңыз")}</p>${seats({ capacity: D.user.capacity, blocked: old.blocked || [] }, true)}</details>
 ${submit(tr("Опубликовать рейс", "Каттамды жарыялоо"))}</form>`,
  );
  picker = addMap([], (p) =>
    addStop({ lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) }),
  );
  if (old.stops) {
    old.stops.forEach(addStop);
    picker?.fitBounds(
      old.stops.map((x) => [x.lat, x.lng]),
      { maxZoom: 14 },
    );
  }
  let previous = start;
  $("#publish").elements.start.onchange = (e) => {
    const value = e.target.value;
    if (!value) return;
    for (const key of ["end", "close"]) {
      const el = $("#publish").elements[key];
      if (el.value)
        el.value = new Date(
          Date.parse(value + "Z") +
            Date.parse(el.value + "Z") -
            Date.parse(previous + "Z"),
        )
          .toISOString()
          .slice(0, 16);
    }
    previous = value;
  };
}
forms.publish = async (p) => {
  const stops = stopPoints.map(({ row }) =>
    Object.fromEntries(
      ["stopName", "lat", "lng", "offset"].map((key) => [
        key === "stopName" ? "name" : key,
        row.querySelector("." + key).value,
      ]),
    ),
  );
  const blocked = Array.from(inside.querySelectorAll(".blocked"), (el) =>
    Number(el.dataset.v),
  );
  const result = await api("publish", { ...p, blocked, stops });
  await load();
  tab = "trips";
  close();
  render();
  manage(result.trip);
};
function whatsapp(b){
 return b.alert?btn('WhatsApp','notifyWA','outline',b.id,'message-circle'):''
}
actions.notifyWA=id=>{
 const b=D.bookings.find(x=>x.id===id)
 let number=b.phone.replace(/\D/g,'')
 if(/^0\d{9}$/.test(number))number='996'+number.slice(1)
 if(number.length===9)number='996'+number
 if(!/^[1-9]\d{9,14}$/.test(number))throw Error(tr('Уточните международный номер','Номерди тактаңыз'))
 window.open('https://wa.me/'+number+'?text='+encodeURIComponent('Шаар&Айыл\n'+b.alert.body),'_blank','noopener,noreferrer')
}
function entry(b, t) {
  const action = (ru, ky, a, cls = "soft") => btn(tr(ru, ky), a, cls, b.id);
  const mark =
    b.board === "yes"
      ? tr("Сел", "Отурду")
      : b.board === "no"
        ? tr("Не явился", "Келген жок")
        : "";
  return `<div class="panel stack"><div class="row split"><b>${b.weight ? b.weight + " кг" : b.seat ? "№ " + b.seat : tr("Очередь", "Кезек")} · ${esc(b.name)}</b>${badge(b.status)}</div>
 <small>${esc(t.stops[b.stop].name)} · ${b.source === "phone" ? tr("По телефону", "Телефон аркылуу") : tr("Сайт", "Сайт")} ${esc(b.email)}</small>
 <div class="row">${tel(b.phone)}${b.extra ? tel(b.extra) : ""}</div>
 ${photoView(b.photo)}
 <div class="row">
 ${b.status === "pending" ? action("Принять", "Кабыл алуу", "accept", "primary") + action("Отклонить", "Баш тартуу", "reject", "danger") : ""}
 ${b.status === "ok" && !b.weight && ["open", "moving"].includes(t.status) ? action("Сел", "Отурду", "board", b.board === "yes" ? "primary" : "outline") + action("Не явился", "Келген жок", "absent", b.board === "no" ? "primary" : "outline") : mark}
 ${b.status === "ok" && b.source === "phone" && t.status === "open" && t.start > D.now ? action("Снять бронь", "Жокко чыгаруу", "unbook", "danger") : ""}
 ${whatsapp(b)}
 ${b.called === false ? action("Отметить звонок", "Чалынды", "called") : b.called === true ? "✓ " + tr("Уведомлён", "Кабарланды") : ""}
 </div></div>`;
}
function report(list,t){
 const rows=list.filter(b=>b.alert&&b.alert.event===t.latestEvent)
 if(!rows.length)return ''
 const accepted=b=>Object.values(b.alert.jobs).some(j=>j.state==='sent')
 const manual=b=>b.alert.manual
 const attention=b=>!manual(b)&&!accepted(b)&&!Object.entries(b.alert.jobs).some(([c,j])=>D.enabledChannels.includes(c)&&['sending','queued'].includes(j.state))
 const labels={sent:tr('сервис принял','кабыл алынды'),failed:tr('ошибка','ката'),sending:tr('отправка','жөнөтүлүүдө'),queued:tr('в очереди','кезекте')}
 const line=b=>Object.entries(b.alert.jobs).map(([key,j])=>key+' · '+(D.enabledChannels.includes(key)||j.state==='sent'?labels[j.state]:tr('не настроен','туташкан эмес'))).join(' / ')||tr('Нет подписок','Жазылуулар жок')
 return '<div class="stack note"><div class="row split"><b>'+tr('Последнее уведомление','Акыркы билдирүү')+'</b>'+btn(tr('Обновить','Жаңылоо'),'refreshReport','plain',t.id,'refresh-cw')+'</div>'+
 tr('Принято сервисами','Кабыл алынган')+': '+rows.filter(accepted).length+' / '+rows.length+' · '+tr('Нужно связаться','Байланыш керек')+': '+rows.filter(attention).length+
 '<small>'+tr('Приём сервисом не гарантирует прочтение.','Кабыл алуу окулду дегенди билдирбейт.')+'</small><details><summary>'+tr('По получателям','Алуучулар')+'</summary>'+
 rows.sort((a,b)=>Number(attention(b))-Number(attention(a))).map(b=>'<hr><div class="stack"><b>'+esc(b.name)+'</b><small>'+line(b)+'</small><div class="row">'+tel(b.phone)+whatsapp(b)+(manual(b)?'✓ '+tr('Связались','Кабарланды'):btn(tr('Отметить контакт','Белгилөө'),'called','outline',b.id))+'</div></div>').join('')+'</details></div>'
}
actions.refreshReport=async id=>{await load();manage(id)}
function manage(id) {
  const t = trip(id),
    list = D.bookings
      .filter((b) => b.trip === id)
      .sort((a, b) => a.stop - b.stop);
  const alive = ["open", "moving"].includes(t.status);
  const control = (ru, ky, key, icon, cls = "soft") =>
    btn(tr(ru, ky), key, cls, id, icon);
  current = "manage:" + id;
  const people = list.filter(
    (b) =>
      b.status === "ok" || (b.alert && b.status === "cancelled"),
  );
  const pendingRows = list.filter((b) => b.status === "pending");
  modal(
    route(t),
    `<div class="row split"><b>${stamp(t.start)} · ${t.price} сом</b>${badge(t.status)}</div>
 ${t.reason || t.delay ? `<p class="note">${esc(t.reason || t.delay)}</p>` : ""}
 ${report(list,t)}
 <p>${tr("Мест свободно", "Бош орун")} · ${t.capacity - t.busy.length}/${t.capacity} · ${tr("В очереди", "Кезекте")} ${list.filter((b) => ["offer", "waiting"].includes(b.status)).length}</p>
 ${t.open ? control("Записать по звонку", "Телефон аркылуу жазуу", "phone", "phone-call", "primary") + shareButtons(t) : ""}
 ${
   alive
     ? `<div class="row">${t.status === "moving" ? control("Завершить", "Аяктоо", "finish", "flag") : control("Начать рейс", "Баштоо", "start", "play")}
 ${sharing === id ? control("Выключить GPS", "GPS өчүрүү", "gpsOff", "map-pin-off") : control("Включить GPS", "GPS күйгүзүү", "gps", "locate-fixed")}
 ${t.open?control("Изменить рейс","Каттамды өзгөртүү","reschedule","calendar-clock"):""}
 ${control("Задержка", "Кечигүү", "delay", "clock-3")}${t.status === "open" ? control("Отменить рейс", "Каттамды токтотуу", "abort", "x", "danger") : ""}</div>`
     : ""
 }
 ${sharing === id ? `<p class="note">${tr("Держите страницу открытой. При блокировке телефона передача может остановиться.", "Баракты ачык калтырыңыз. Телефон кулпуланса GPS токтошу мүмкүн.")}</p>` : ""}
 ${pendingRows.length ? `<h3>${tr("Новые заявки", "Жаңы арыздар")}</h3>${pendingRows.map((b) => entry(b, t)).join("")}` : ""}
 <h3>${t.status === "cancelled" ? tr("Обзвон пассажиров", "Жүргүнчүлөргө чалуу") : tr("Список по остановкам", "Аялдамалар боюнча")}</h3>
 ${t.stops
   .map(
     (x, i) =>
       `<b>${clock(t, x)} · ${esc(x.name)}</b>${people
         .filter((b) => b.stop === i)
         .map((b) => entry(b, t))
         .join("")}`,
   )
   .join("")}
 ${control("Повторить рейс", "Кайталоо", "create", "copy-plus")}`,
  );
}
function changeBooking(booking, a, data = {}) {
  const t = D.bookings.find((b) => b.id === booking).trip;
  return update(a, { booking, ...data }, t);
}
actions.reschedule=id=>{
 const t=trip(id)
 modal(route(t),'<form id="reschedule">'+field(tr('Выезд · Бишкек','Жөнөө · Бишкек'),'start','datetime-local',t.start)+
 '<label>'+tr('Изменить остановку','Аялдаманы өзгөртүү')+'<select name="stop">'+opt('',tr('Оставить как есть','Өзгөртпөө'))+t.stops.map((x,i)=>opt(i,x.name)).join('')+'</select></label><div id="pickup" class="stack"></div>'+
 field(tr('Причина изменения','Өзгөртүү себеби'),'reason')+submit(tr('Сохранить и уведомить всех','Сактоо жана кабарлоо'))+'</form>')
 $('#reschedule').elements.stop.onchange=e=>{
 const x=t.stops[e.target.value]
 $('#pickup').innerHTML=x?field(tr('Название','Аты'),'name','text',x.name)+field(tr('Широта','Кеңдик'),'lat','number',x.lat,'required step="any"')+field(tr('Долгота','Узундук'),'lng','number',x.lng,'required step="any"'):''
 }
 forms.reschedule=async p=>{await update('reschedule',{...p,trip:id},id);if(sharing===id){stopGeo();sharing=''}}
}
async function journey(a, id) {
  const t = trip(id),
    p = { trip: id };
  if(a==='delay'||a==='abort'){
    const cancelled=a==='abort'
    const rows=D.bookings.filter(b=>b.trip===id&&['ok','pending','waiting','offer'].includes(b.status))
    const has=(b,key)=>D.enabledChannels.includes(key)&&!!({email:b.email,push:b.pushOn,telegram:b.telegramOn})[key]
    const stats=['email','push','telegram'].map((key,i)=>['Email','Push','Telegram'][i]+' · '+rows.filter(b=>has(b,key)).length).join(' / ')
    const calls=rows.filter(b=>!D.enabledChannels.some(key=>has(b,key))).length
    modal(cancelled?tr('Отмена рейса','Каттамды токтотуу'):tr('Задержка рейса','Каттам кечигүүдө'),
      '<p>'+route(t)+' · '+stamp(t.start)+'</p><form id="announce"><label>'+tr('Причина и подробности','Себеби жана маалымат')+
      '<textarea name="reason" rows="4" maxlength="500" required></textarea></label><div class="stack note"><b>'+tr('Заявок','Арыздар')+' · '+rows.length+'</b>'+stats+
      '<p>'+tr('Нужен звонок или WhatsApp','Чалуу же WhatsApp керек')+' · '+calls+'</p></div>'+
      submit(cancelled?tr('Отменить рейс и уведомить','Токтотуу жана кабарлоо'):tr('Сообщить о задержке','Кечигүүнү билдирүү'),'send')+btn(tr('Назад','Артка'),'manage','outline',id)+'</form>')
    forms.announce=async data=>{
      await update(a,{trip:id,reason:data.reason},id)
      if(cancelled&&sharing===id){stopGeo();sharing=''}
    }
    return
  }
  if (
    a !== "delay" &&
    !confirm(
      route(t) +
        " · " +
        stamp(t.start) +
        " — " +
        tr("Подтвердить действие?", "Ырастайсызбы?"),
    )
  )
    return;
  await update(a, p, id);
  if (["abort", "finish"].includes(a) && sharing === id) {
    stopGeo();
    sharing = "";
  }
}
Object.assign(actions, {
  create,
  manage,
  addStop: () => addStop({}),
  removeStop: (v, b) => {
    const i = stopPoints.findIndex((x) => x.row === b.closest(".stop"));
    const [{ row, pin }] = stopPoints.splice(i, 1);
    row.remove();
    pin?.remove();
  },
  block: (v, b) => b.classList.toggle("blocked"),
  phone: (id) => reserve(id, "phone"),
  accept: (id) => changeBooking(id, "decision", { accept: true }),
  reject: (id) => {
    const reason = prompt(
      tr("Причина отказа (необязательно)", "Себеби (милдеттүү эмес)"),
    );
    if (reason !== null) return changeBooking(id, "decision", { reason });
  },
  board: (id) => changeBooking(id, "board", { present: true }),
  absent: (id) => changeBooking(id, "board", { present: false }),
  unbook: (id) => {
    if (confirm(tr("Отменить бронь?", "Бронду жокко чыгарасызбы?")))
      return changeBooking(id, "cancel");
  },
  called: (id) => changeBooking(id, "called",{event:D.bookings.find(b=>b.id===id).alert.event}),
  delay: (id) => journey("delay", id),
  abort: (id) => journey("abort", id),
  start: (id) => journey("start", id),
  finish: (id) => journey("finish", id),
  gpsOff: async (id) => {
    stopGeo();
    sharing = "";
    await update("location", { trip: id, off: true }, id);
  },
  gps: async (id) => {
    if (!navigator.geolocation)
      return toast(tr("Для GPS нужен HTTPS", "GPS үчүн HTTPS керек"));
    if (
      !confirm(
        tr(
          "Подтверждённые пассажиры увидят ваше положение. Начать передачу?",
          "Жүргүнчүлөр жайгашкан жериңизди көрүшөт. Улантасызбы?",
        ),
      )
    )
      return;
    if (sharing) await actions.gpsOff(sharing);
    let last = 0;
    stopGeo();
    watch = navigator.geolocation.watchPosition(
      async ({ coords }) => {
        if (Date.now() - last < 14000) return;
        last = Date.now();
        try {
          await api("location", {
            trip: id,
            lat: coords.latitude,
            lng: coords.longitude,
          });
          if (sharing !== id) {
            sharing = id;
            if (dialog.open && current === "manage:" + id) manage(id);
          }
        } catch (e) {
          stopGeo();
          sharing = "";
          toast(e.message);
        }
      },
      () => {
        stopGeo();
        sharing = "";
        toast(tr("Геолокация недоступна", "Геолокация жеткиликсиз"));
      },
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
  },
});
