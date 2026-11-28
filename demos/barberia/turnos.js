/* Turnos plan 3 (Turnos y Turnos Pro de la muestra de barbería).
   Reserva confirmada al instante, seña opcional, cancelación con link único y aviso del día anterior.
   Firebase (t3/<sitio>/...):
     ocupados/<agenda>/<fecha>/<minuto> = {id, v}   lo único público (v = vencimiento de la seña en ms, 0 = firme)
     turnos/<id>      el público solo crea; leer y cambiar es del dueño
     claves/<id>      token del link para cancelar · bajas/<id> token que manda el cliente al cancelar
     historial/<id>/  quién, qué y cuándo (nunca se borra) · avisos/<id> suscripción Web Push
     config/sena      {on, alias, monto, horas, todos, serv:[nombres]}
   Usa reservas.js (ics, imagen, normCel) y qr.js. */
(function () {
  var css = '.t3{min-width:0}.t3 label.t3-et,.t3 .t3-et{display:block;font-weight:700;margin:14px 0 6px;font-size:.95em}.t3 select,.t3 input[type=text],.t3 input[type=tel],.t3 input[type=email]{width:100%;padding:12px;border-radius:10px;border:1px solid var(--ag-borde,#ccc);background:var(--ag-fondo,#fff);color:inherit;font:inherit;box-sizing:border-box}' +
    '.t3-dias,.t3-horas,.t3-pros{display:flex;gap:8px;flex-wrap:wrap}.t3-dias{flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px}.t3-b{border:1px solid var(--ag-borde,#ccc);background:var(--ag-fondo,#fff);color:inherit;border-radius:10px;padding:9px 12px;font:inherit;cursor:pointer;min-width:62px;text-align:center}.t3-b small{display:block;opacity:.7;font-size:.8em}' +
    '.t3-b[aria-pressed=true]{background:var(--ag-acento,#111);border-color:var(--ag-acento,#111);color:var(--ag-sobre-acento,#fff)}.t3-b:disabled{opacity:.3;text-decoration:line-through;cursor:not-allowed}.t3-res{margin:14px 0;min-height:1.4em}' +
    '.t3-form{display:grid;grid-template-columns:1fr 1fr;gap:10px}.t3-form .t3-full{grid-column:1/-1}.t3-ok{width:100%;padding:14px;border:0;border-radius:12px;background:var(--ag-acento,#111);color:var(--ag-sobre-acento,#fff);font:inherit;font-weight:700;cursor:pointer}.t3-ok:disabled{opacity:.4;cursor:not-allowed}' +
    '.t3-chk{display:flex;gap:10px;align-items:flex-start;font-size:.95em;cursor:pointer}.t3-chk input{width:20px;height:20px;margin:2px 0 0;accent-color:var(--ag-acento,#111)}.t3-priv{font-size:.82em;opacity:.75;margin:4px 0 0}.t3-hola{font-size:.92em;margin:0 0 4px}.t3-hola button{background:none;border:0;color:inherit;text-decoration:underline;font:inherit;cursor:pointer;padding:0}' +
    '.t3-msg{margin-top:10px}.t3-conf{border:1px solid var(--ag-borde,currentColor);border-radius:14px;padding:16px;text-align:left}.t3-conf h3{margin:0 0 8px}.t3-conf dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:10px 0 14px}.t3-conf dt{opacity:.7}.t3-conf dd{margin:0;font-weight:600}' +
    '.t3-acc{display:grid;grid-template-columns:1fr 1fr;gap:8px}.t3-acc a,.t3-acc button{display:block;text-align:center;padding:11px 10px;border-radius:10px;border:1px solid var(--ag-borde,currentColor);background:transparent;color:inherit;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}.t3-acc .t3-wa{background:#25d366;border-color:#25d366;color:#fff}.t3-acc .t3-can{color:#c0392b;border-color:#c0392b}' +
    '.t3-sena{background:color-mix(in srgb,var(--ag-acento,#111) 12%,transparent);border-radius:12px;padding:12px 14px;margin:0 0 12px}.t3-sena b{font-size:1.05em}.t3-otro{margin-top:12px;background:none;border:0;color:inherit;text-decoration:underline;font:inherit;cursor:pointer}' +
    '@media(max-width:560px){.t3-form{grid-template-columns:1fr}.t3-acc{grid-template-columns:1fr}}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var D = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], DL = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var hhmm = function (n) { return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); };
  var iso = function (d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var minutos = function (t) { var h = /(\d+)\s*h/.exec(t), m = /(\d+)\s*min/.exec(t) || /h\s*(\d+)/.exec(t); return (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0); };
  var esc = function (x) { return String(x == null ? '' : x).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); };
  var pesos = function (n) { return '$' + Number(n || 0).toLocaleString('es-AR'); };
  var fechaTxt = function (f, ini) { var d = new Date(f + 'T12:00:00'); return DL[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1) + (ini != null ? ' a las ' + hhmm(ini) + ' h' : ''); };
  var token = function () { var a = new Uint8Array(16), c = 'abcdefghijkmnpqrstuvwxyz23456789', r = ''; crypto.getRandomValues(a); for (var i = 0; i < a.length; i++) r += c[a[i] % c.length]; return r; };
  var KC = 't3_cliente';
  function leerCliente() { try { return JSON.parse(localStorage.getItem(KC)) || null; } catch (e) { return null; } }
  function guardarCliente(o) { try { localStorage.setItem(KC, JSON.stringify(o)); } catch (e) {} }
  function b64(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); var r = atob(s + '==='.slice((s.length + 3) % 4)), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  function b64u(buf) { if (!buf) return ''; var b = new Uint8Array(buf), s = ''; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }

  /* Sena: aplica si está prendida, el servicio entra y faltan más horas que el plazo */
  function senaPara(cfg, servicio, inicioMs, ahoraMs) {
    var s = cfg && cfg.sena; if (!s || !s.on || !(+s.monto > 0)) return null;
    var lista = s.serv ? Object.keys(s.serv).map(function (k) { return s.serv[k]; }) : [];
    if (!s.todos && lista.indexOf(servicio) < 0) return null;
    var horas = +s.horas > 0 ? +s.horas : 2;
    if (inicioMs - ahoraMs < horas * 3600e3) return null; /* turno muy cercano: se confirma sin seña */
    return { monto: +s.monto, alias: s.alias || '', vence: ahoraMs + horas * 3600e3, horas: horas };
  }

  var T = window.Turnos3 = { senaPara: senaPara, montar: function (el, c) {
    var P = c.paso || 30, H = c.horario, base = 't3/' + c.sitio;
    var sv = c.servicios.map(function (x) { return { nombre: x.nombre, dur: x.dur, min: x.min || minutos(x.dur), precio: x.precio }; });
    var dias = []; for (var i = 0; i < 28 && dias.length < (c.dias || 12); i++) { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); if (H[d.getDay()]) dias.push(d); }
    var PR = c.pros || null, sel = { s: 0, d: dias[0], h: null, p: -1 }, N = PR ? 1 : 0, ocup = {}, cfg = {}, enviando = false, sub = null, db = null;
    var agDe = function (p) { return p.id.indexOf(c.sitio + '-') === 0 ? p.id.slice(c.sitio.length + 1) : p.id; };
    var C = window.FIREBASE_CONFIG;
    if (C && C.apiKey && window.firebase) { if (!firebase.apps.length) firebase.initializeApp(C); db = firebase.database(); }
    el.classList.add('t3');
    if (!db) { el.innerHTML = '<p>No se pudo conectar la agenda. Escribinos por WhatsApp para sacar tu turno.</p>'; return; }
    var pushOk = !!(window.AVISOS && AVISOS.vapid && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
    var cli = leerCliente();
    el.innerHTML = '<div class="t3-pasos">' +
      (PR ? '<span class="t3-et">1. Profesional</span><div class="t3-pros" role="group" aria-label="Profesional"><button type="button" class="t3-b" data-p="-1" aria-pressed="true">Sin preferencia<small>el primero libre</small></button>' + PR.map(function (p, i) { return '<button type="button" class="t3-b" data-p="' + i + '" aria-pressed="false">' + esc(p.nombre) + '<small>' + esc(p.rol || '') + '</small></button>'; }).join('') + '</div>' : '') +
      '<label class="t3-et" for="t3-serv-' + c.sitio + '">' + (N + 1) + '. Servicio</label><select id="t3-serv-' + c.sitio + '" class="t3-serv">' + sv.map(function (x, i) { return '<option value="' + i + '">' + esc(x.nombre) + ' · ' + esc(x.dur) + (x.precio ? ' · ' + pesos(x.precio) : '') + '</option>'; }).join('') + '</select>' +
      '<span class="t3-et">' + (N + 2) + '. Día</span><div class="t3-dias" role="group" aria-label="Día"></div>' +
      '<span class="t3-et">' + (N + 3) + '. Horario</span><div class="t3-horas" role="group" aria-label="Horario"><p>Cargando horarios…</p></div>' +
      '<p class="t3-res" role="status"></p>' +
      '<div class="t3-form"><p class="t3-hola t3-full" hidden></p>' +
      '<input type="text" class="t3-nom" maxlength="40" placeholder="Tu nombre" autocomplete="given-name" aria-label="Tu nombre">' +
      '<input type="tel" class="t3-cel" inputmode="tel" maxlength="20" placeholder="Celular (ej. 1155554444)" autocomplete="tel-national" aria-label="Tu celular">' +
      '<input type="email" class="t3-mail t3-full" maxlength="80" placeholder="Tu mail (para el recordatorio)" autocomplete="email" aria-label="Tu mail">' +
      (pushOk ? '<label class="t3-chk t3-full"><input type="checkbox" class="t3-aviso"> <span>Avisame el día anterior por notificación</span></label><p class="t3-aviso-msg t3-full t3-priv" role="status"></p>' : '') +
      '<button class="t3-ok t3-full" type="button" disabled>Confirmar turno</button>' +
      '<p class="t3-priv t3-full">Usamos tu nombre, celular y mail solo para tu turno y el recordatorio. <a href="' + (c.privacidad || '../../privacidad.html') + '" target="_blank" rel="noopener">Política de privacidad</a>.</p></div>' +
      '<div class="t3-msg" role="status"></div></div><div class="t3-fin" hidden></div>';
    var q = function (s) { return el.querySelector(s); };
    function pintarHola() {
      var h = q('.t3-hola');
      if (cli && cli.nombre) { q('.t3-nom').value = cli.nombre; q('.t3-cel').value = cli.cel || ''; q('.t3-mail').value = cli.mail || ''; h.hidden = false; h.innerHTML = 'Hola ' + esc(cli.nombre) + ', ya tenemos tus datos. <button type="button" class="t3-cambiar">No soy yo</button>'; }
      else h.hidden = true;
    }
    pintarHola();
    el.addEventListener('click', function (e) { if (e.target.closest('.t3-cambiar')) { cli = null; try { localStorage.removeItem(KC); } catch (er) {} ['.t3-nom', '.t3-cel', '.t3-mail'].forEach(function (s) { q(s).value = ''; }); pintarHola(); q('.t3-nom').focus(); } });

    var libreSlot = function (ag, f, m, ahora) { var x = ((ocup[ag] || {})[f] || {})[m]; return !x || (x.v > 0 && x.v < ahora); };
    function agLibre(d, m, need) {
      var ahora = Date.now(), f = iso(d), cand = !PR ? [-1] : sel.p >= 0 ? [sel.p] : PR.map(function (_, i) { return i; });
      for (var k = 0; k < cand.length; k++) {
        var pi = cand[k], ag = pi < 0 ? 'local' : agDe(PR[pi]), ok = pi < 0 || !PR[pi].dias || PR[pi].dias.indexOf(d.getDay()) >= 0;
        for (var j = 0; ok && j < need; j++) if (!libreSlot(ag, f, m + j * P, ahora)) ok = false;
        if (ok) return { pi: pi, ag: ag };
      }
      return null;
    }
    function libres() {
      var d = sel.d, ab = H[d.getDay()][0], ce = H[d.getDay()][1], need = Math.ceil(sv[sel.s].min / P), r = [], hoy = iso(d) === iso(new Date()), n = new Date(), ya = n.getHours() * 60 + n.getMinutes();
      for (var m = ab * 60; m + sv[sel.s].min <= ce * 60; m += P) r.push([m, !(hoy && m < ya + 30) && !!agLibre(d, m, need)]);
      return r;
    }
    var cargado = false;
    function pintar() {
      q('.t3-dias').innerHTML = dias.map(function (d) { return '<button type="button" class="t3-b" data-d="' + iso(d) + '" aria-pressed="' + (iso(d) === iso(sel.d)) + '">' + D[d.getDay()] + '<small>' + d.getDate() + '/' + (d.getMonth() + 1) + '</small></button>'; }).join('');
      if (!cargado) return;
      var l = libres(); if (sel.h !== null && !l.some(function (x) { return x[0] === sel.h && x[1]; })) sel.h = null;
      q('.t3-horas').innerHTML = l.some(function (x) { return x[1]; }) ? l.map(function (x) { return '<button type="button" class="t3-b" data-h="' + x[0] + '"' + (x[1] ? '' : ' disabled') + ' aria-pressed="' + (x[0] === sel.h) + '">' + hhmm(x[0]) + '</button>'; }).join('') : '<p>No quedan horarios este día. Probá con otro.</p>';
      var s = sv[sel.s];
      q('.t3-res').innerHTML = sel.h === null ? 'Elegí un horario libre para <b>' + esc(s.nombre) + '</b> (' + esc(s.dur) + ').' : '<b>' + esc(s.nombre) + '</b> · ' + D[sel.d.getDay()] + ' ' + sel.d.getDate() + '/' + (sel.d.getMonth() + 1) + ' · ' + hhmm(sel.h) + ' a ' + hhmm(sel.h + s.min) + (s.precio ? ' · ' + pesos(s.precio) : '');
      q('.t3-ok').disabled = sel.h === null || enviando;
    }
    db.ref(base + '/ocupados').on('value', function (x) { ocup = x.val() || {}; cargado = true; pintar(); }, function () { q('.t3-horas').innerHTML = '<p>No se pudieron cargar los horarios. Recargá la página.</p>'; });
    db.ref(base + '/config').on('value', function (x) { cfg = x.val() || {}; });
    setInterval(pintar, 60000); /* las señas vencidas se liberan solas */
    if (PR) q('.t3-pros').onclick = function (e) { var b = e.target.closest('[data-p]'); if (!b) return; sel.p = +b.dataset.p; [].forEach.call(q('.t3-pros').children, function (x) { x.setAttribute('aria-pressed', x === b); }); pintar(); };
    T.elegirPro = function (i) { var b = q('.t3-pros [data-p="' + i + '"]'); if (b) b.click(); };
    q('.t3-serv').onchange = function (e) { sel.s = +e.target.value; pintar(); };
    q('.t3-dias').onclick = function (e) { var b = e.target.closest('[data-d]'); if (!b) return; sel.d = dias.filter(function (d) { return iso(d) === b.dataset.d; })[0]; sel.h = null; pintar(); };
    q('.t3-horas').onclick = function (e) { var b = e.target.closest('[data-h]'); if (!b || b.disabled) return; sel.h = +b.dataset.h; pintar(); };

    /* Aviso del día anterior: pide permiso al marcar la casilla y guarda la suscripción */
    var reg = null;
    function suscribir() {
      if (Reservas.esIOSsinInstalar && Reservas.esIOSsinInstalar()) return Promise.reject(new Error('ios'));
      return navigator.serviceWorker.register('sw-avisos.js').then(function (r) { reg = r; return navigator.serviceWorker.ready; })
        .then(function () { return Notification.requestPermission(); })
        .then(function (p) { if (p !== 'granted') throw new Error('denegado'); return reg.pushManager.getSubscription(); })
        .then(function (s) { /* si había una suscripción con otra clave, se rehace */
          var k = s && s.options && s.options.applicationServerKey ? b64u(s.options.applicationServerKey) : null;
          if (s && k && k !== AVISOS.vapid) return s.unsubscribe().then(function () { return null; });
          return s;
        })
        .then(function (s) { return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(AVISOS.vapid) }); })
        .then(function (s) { var j = s.toJSON(); sub = { endpoint: j.endpoint, p256dh: (j.keys || {}).p256dh || '', auth: (j.keys || {}).auth || '' }; return sub; });
    }
    if (pushOk) q('.t3-aviso').onchange = function () {
      var m = q('.t3-aviso-msg'), ch = this;
      if (!ch.checked) { sub = null; m.textContent = ''; return; }
      m.textContent = 'Activando…';
      suscribir().then(function () { m.textContent = '🔔 Listo: el día anterior te llega una notificación.'; }, function (er) {
        ch.checked = false; sub = null;
        m.innerHTML = er.message === 'ios' ? 'En iPhone primero agregá esta web a tu pantalla de inicio (Compartir → Agregar a inicio) y abrila desde ese ícono.' : er.message === 'denegado' ? 'No diste permiso para notificaciones. Igual te mandamos el recordatorio por mail.' : 'No se pudo activar el aviso en este navegador. Igual te mandamos el recordatorio por mail.';
      });
    };

    q('.t3-ok').onclick = function () {
      if (sel.h === null || enviando) return;
      var s = sv[sel.s], nom = q('.t3-nom').value.trim().slice(0, 40), cel = Reservas.normCel(q('.t3-cel').value), mail = q('.t3-mail').value.trim().toLowerCase(), msg = q('.t3-msg');
      if (nom.length < 2) { msg.textContent = 'Escribí tu nombre.'; q('.t3-nom').focus(); return; }
      if (!Reservas.celOk(cel)) { msg.textContent = 'Escribí tu celular con código de área, sin 0 ni 15 (ej. 1155554444).'; q('.t3-cel').focus(); return; }
      if (!mail || !Reservas.mailOk(mail)) { msg.textContent = 'Escribí un mail válido: ahí te llega el recordatorio.'; q('.t3-mail').focus(); return; }
      var need = Math.ceil(s.min / P), lib = agLibre(sel.d, sel.h, need);
      if (!lib) { msg.textContent = 'Ese horario se acaba de ocupar. Elegí otro.'; sel.h = null; pintar(); return; }
      enviando = true; q('.t3-ok').disabled = true; msg.textContent = 'Confirmando…';
      var f = iso(sel.d), h0 = sel.h, ahora = Date.now(), ini = new Date(f + 'T' + hhmm(h0) + ':00').getTime();
      var sena = senaPara(cfg, s.nombre, ini, ahora), id = db.ref(base + '/turnos').push().key, k = token(), TS = firebase.database.ServerValue.TIMESTAMP;
      var pro = lib.pi >= 0 ? PR[lib.pi].nombre : '';
      var t = { fecha: f, ini: h0, min: s.min, ag: lib.ag, servicio: s.nombre, precio: String(s.precio || ''), nombre: nom, cel: cel, email: mail, estado: sena ? 'pendiente_sena' : 'confirmado', creado: TS, aviso: !!sub };
      if (pro) t.pro = pro;
      if (sena) { t.vence = sena.vence; t.sena = sena.monto; }
      var up = {};
      up[base + '/turnos/' + id] = t; up[base + '/claves/' + id] = k;
      for (var j = 0; j < need; j++) up[base + '/ocupados/' + lib.ag + '/' + f + '/' + (h0 + j * P)] = { id: id, v: sena ? sena.vence : 0 };
      up[base + '/historial/' + id + '/' + db.ref().push().key] = { t: TS, quien: 'cliente', que: sena ? 'Reservó (pendiente de seña)' : 'Reservó (confirmado)' };
      if (sub) up[base + '/avisos/' + id] = { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, k: k };
      var limite = new Promise(function (_, no) { setTimeout(function () { no(new Error('tiempo')); }, 12000); });
      Promise.race([db.ref().update(up), limite]).then(function () {
        cli = { nombre: nom, cel: cel, mail: mail }; guardarCliente(cli);
        var u = new URL('cancelar.html', location.href);
        [['s', c.sitio], ['id', id], ['k', k], ['ag', lib.ag], ['f', f], ['i', h0], ['sv', s.nombre], ['n', c.negocio]].forEach(function (x) { u.searchParams.set(x[0], x[1]); });
        var o = { id: id, negocio: c.negocio, servicio: s.nombre + (pro ? ' · con ' + pro : ''), fecha: f, ini: h0, min: s.min, nombre: nom, lugar: c.lugar, baja: u.href, sena: sena, num: c.num };
        if (sub && reg) { try { (reg.active || reg.waiting || reg.installing).postMessage({ turno: { id: id, fecha: f, ini: h0, servicio: o.servicio, negocio: c.negocio, url: location.href.split('#')[0], icono: AVISOS.icono || '' } }); } catch (er) {} }
        T.ultimo = o; mostrarFin(o);
        sel.h = null; sub = null; if (pushOk) { q('.t3-aviso').checked = false; q('.t3-aviso-msg').textContent = ''; }
        msg.textContent = ''; enviando = false; pintarHola(); pintar();
      }, function (e) {
        enviando = false;
        msg.textContent = /permission/i.test(e && (e.code || e.message)) ? 'Ese horario se acaba de ocupar. Elegí otro.' : 'No se pudo confirmar. Revisá la conexión y probá de nuevo.';
        sel.h = null; pintar();
      });
    };

    function mostrarFin(o) {
      var fin = q('.t3-fin'), cuando = fechaTxt(o.fecha, o.ini);
      var det = 'Turno a nombre de ' + o.nombre + '. Para cancelar: ' + o.baja;
      var compartir = 'https://wa.me/?text=' + encodeURIComponent('Mi turno en ' + o.negocio + ': ' + o.servicio + ', ' + cuando + (o.lugar ? '. ' + o.lugar : '') + '.\nSi no puedo ir, lo cancelo acá: ' + o.baja);
      var h = '<div class="t3-conf"><h3>' + (o.sena ? 'Turno reservado: falta la seña' : '✓ Turno confirmado') + '</h3>';
      if (o.sena) {
        var hv = new Date(o.sena.vence), comp = 'https://wa.me/' + o.num + '?text=' + encodeURIComponent('Hola ' + o.negocio + '! Te mando el comprobante de la seña (' + pesos(o.sena.monto) + ') del turno de ' + o.nombre + ': ' + o.servicio + ', ' + cuando + '.');
        h += '<div class="t3-sena">Para confirmarlo, transferí <b>' + pesos(o.sena.monto) + '</b> al alias <b>' + esc(o.sena.alias) + '</b> y mandanos el comprobante antes de las <b>' + hhmm(hv.getHours() * 60 + hv.getMinutes()) + ' h</b>' + (iso(hv) !== iso(new Date()) ? ' del ' + hv.getDate() + '/' + (hv.getMonth() + 1) : '') + '. Si no llega, el horario se libera solo.<div class="t3-acc" style="margin-top:10px"><a class="t3-wa" href="' + comp + '" target="_blank" rel="noopener" style="grid-column:1/-1">Mandar comprobante por WhatsApp</a></div></div>';
      }
      h += '<dl><dt>Servicio</dt><dd>' + esc(o.servicio) + '</dd><dt>Día</dt><dd>' + esc(cuando) + '</dd><dt>Nombre</dt><dd>' + esc(o.nombre) + '</dd>' + (o.lugar ? '<dt>Dónde</dt><dd>' + esc(o.lugar) + '</dd>' : '') + '</dl>' +
        '<div class="t3-acc"><a href="#" class="t3-ics">Guardar en el calendario</a>' + (o.sena ? '' : '<button type="button" class="t3-img">Guardar como imagen</button>') +
        '<a class="t3-wa" href="' + compartir + '" target="_blank" rel="noopener">Compartir por WhatsApp</a><a class="t3-can" href="' + esc(o.baja) + '">Cancelar turno</a></div>' +
        '<button type="button" class="t3-otro">Sacar otro turno</button></div>';
      fin.innerHTML = h; fin.hidden = false; q('.t3-pasos').hidden = true;
      fin.scrollIntoView({ block: 'nearest' });
      fin.querySelector('.t3-ics').onclick = function (e) { e.preventDefault(); var a = document.createElement('a'); a.href = Reservas.ics({ titulo: o.servicio + ' · ' + o.negocio, fecha: o.fecha, ini: o.ini, min: o.min, lugar: o.lugar, detalle: det }); a.download = 'turno-' + o.fecha + '.ics'; document.body.appendChild(a); a.click(); a.remove(); };
      var bi = fin.querySelector('.t3-img'); if (bi) bi.onclick = function () { Reservas.guardarImagen({ negocio: o.negocio, servicio: o.servicio, fecha: o.fecha, ini: o.ini, nombre: o.nombre, lugar: o.lugar, baja: o.baja, color: getComputedStyle(el).getPropertyValue('--ag-acento').trim() || '#16171b' }); };
      fin.querySelector('.t3-otro').onclick = function () { fin.hidden = true; fin.innerHTML = ''; q('.t3-pasos').hidden = false; pintarHola(); pintar(); };
    }
    pintar();
  } };
})();
