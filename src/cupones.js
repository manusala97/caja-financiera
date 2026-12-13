// Sincronización con Control de cupones.
// Cada ticket con 72 hs cumplidas genera dos movimientos (los pagos y cobros se cargan a mano, como siempre):
//   · CC LA FORTALEZA POSNET: ingreso_transf (le debemos) por el neto del local
//   · CC PROVEEDOR POSNET:    retiro_transf  (nos debe)   por el neto del proveedor
// Cada movimiento lleva ref_externa "cupones:<ticket>:local|prov": entra una sola vez, se actualiza si cambia
// (ej. Mauri corrige el % del proveedor) y se borra si el ticket se elimina en Control de cupones.

export const CC_LOCAL = "LA FORTALEZA POSNET";
export const CC_PROV = "PROVEEDOR POSNET";

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
const pesos = (n) => "$" + Number(n).toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const pct = (n) => String(Number(n)).replace(".", ",") + "%";

export function buscarCC(clientes, nombre) {
  const objetivo = norm(nombre);
  return (clientes || []).find((c) => norm(`${c.nombre || ""} ${c.apellido || ""}`) === objetivo || norm(c.nombre) === objetivo) || null;
}

// Qué movimientos tienen que existir según los tickets.
export function movimientosEsperados(tickets, idLocal, idProv) {
  const out = [];
  for (const t of tickets || []) {
    const desc = `Cupón ${t.cupon || "s/n"}${t.tarjeta ? " · " + t.tarjeta : ""}${t.tipo_tarjeta ? " " + ({ debito: "débito", credito: "crédito" }[t.tipo_tarjeta] || t.tipo_tarjeta) : ""} · bruto ${pesos(t.bruto)}`;
    const hora = String(t.fecha_hora || "").slice(11, 16) || "00:00";
    if (idLocal) out.push({
      ref_externa: `cupones:${t.id}:local`, cliente_id: idLocal, fecha: t.fecha_cobro, hora,
      tipo: "ingreso_transf", moneda: "ARS", monto: Number(t.neto_local),
      nota: `${desc} − ${pct(t.gestion_pct)} = le debemos ${pesos(t.neto_local)} (Control de cupones)`,
    });
    if (idProv) out.push({
      ref_externa: `cupones:${t.id}:prov`, cliente_id: idProv, fecha: t.fecha_cobro, hora,
      tipo: "retiro_transf", moneda: "ARS", monto: Number(t.neto_proveedor),
      nota: `${desc} − ${pct(t.prov_pct)}${t.prov_pct_estimado ? " (estimado, falta confirmar débito/crédito)" : ""} = nos debe ${pesos(t.neto_proveedor)} (Control de cupones)`,
    });
  }
  return out;
}

// Compara con lo que ya está cargado: qué insertar, qué actualizar y qué borrar.
// Solo se borran movimientos de cupones con fecha dentro del período que se consultó (desde en adelante).
export function planSync(esperados, existentes, desde) {
  const porRef = new Map((existentes || []).map((m) => [m.ref_externa, m]));
  const insertar = [], actualizar = [];
  const vistos = new Set();
  for (const e of esperados) {
    vistos.add(e.ref_externa);
    const m = porRef.get(e.ref_externa);
    if (!m) { insertar.push(e); continue; }
    const cambio = Number(m.cliente_id) !== Number(e.cliente_id) || Math.abs(Number(m.monto) - e.monto) > 0.005
      || String(m.fecha) !== String(e.fecha) || m.nota !== e.nota || m.tipo !== e.tipo || m.moneda !== e.moneda;
    if (cambio) actualizar.push({ id: m.id, cambios: { cliente_id: e.cliente_id, monto: e.monto, fecha: e.fecha, nota: e.nota, tipo: e.tipo, moneda: e.moneda } });
  }
  const borrar = (existentes || []).filter((m) => !vistos.has(m.ref_externa) && String(m.fecha) >= String(desde)).map((m) => m.id);
  return { insertar, actualizar, borrar };
}

// Trae los tickets por el puente /api/cupones y deja las CC al día. Devuelve un resumen o null si no está configurado.
export async function sincronizarCupones(SB, apikey) {
  const { data: { session } } = await SB.auth.getSession();
  if (!session) return null;
  const r = await fetch("/api/cupones", {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "x-caja-apikey": apikey },
  });
  if (!r.ok) {
    let msg = `error ${r.status}`;
    try { msg = (await r.json()).error || msg; } catch { /* respuesta sin JSON */ }
    throw new Error(msg);
  }
  const d = await r.json();
  if (!d.configurado) return null;

  const { data: clientes, error: eCl } = await SB.from("clientes").select("id,nombre,apellido");
  if (eCl) throw new Error(eCl.message);
  const local = buscarCC(clientes, CC_LOCAL), prov = buscarCC(clientes, CC_PROV);
  const faltan = [!local && CC_LOCAL, !prov && CC_PROV].filter(Boolean);

  const { data: existentes, error: eEx } = await SB.from("movimientos_cc")
    .select("id,cliente_id,ref_externa,monto,fecha,nota,tipo,moneda").like("ref_externa", "cupones:%").limit(50000);
  if (eEx) throw new Error(/ref_externa/.test(eEx.message) ? "Falta correr migration_cupones_ref_externa.sql en Supabase" : eEx.message);

  const esperados = movimientosEsperados(d.tickets, local?.id, prov?.id);
  // si falta una CC, no se toca nada de esa CC
  const existentesUtiles = (existentes || []).filter((m) => (local || !m.ref_externa.endsWith(":local")) && (prov || !m.ref_externa.endsWith(":prov")));
  const plan = planSync(esperados, existentesUtiles, d.desde);

  if (plan.insertar.length) {
    const { error } = await SB.from("movimientos_cc").upsert(plan.insertar, { onConflict: "ref_externa", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }
  for (const u of plan.actualizar) {
    const { error } = await SB.from("movimientos_cc").update(u.cambios).eq("id", u.id);
    if (error) throw new Error(error.message);
  }
  if (plan.borrar.length) {
    const { error } = await SB.from("movimientos_cc").delete().in("id", plan.borrar).like("ref_externa", "cupones:%");
    if (error) throw new Error(error.message);
  }
  return { nuevos: plan.insertar.length, actualizados: plan.actualizar.length, borrados: plan.borrar.length, faltan, tickets: (d.tickets || []).length };
}
