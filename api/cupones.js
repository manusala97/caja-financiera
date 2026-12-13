// Puente con Control de cupones (solo lectura).
// Devuelve los tickets con 72 hs cumplidas, con el neto del local y el del proveedor, para armar las CC.
// La llave de Control de cupones vive solo acá (variable de entorno CUPONES_LLAVE): nunca llega al navegador.
// Solo responde a un usuario con sesión iniciada en Caja financiera.
//
// Variables de entorno (Vercel › Settings › Environment Variables):
//   CUPONES_URL       dirección del proyecto de Supabase de Control de cupones (https://xxxx.supabase.co)
//   CUPONES_ANON_KEY  clave pública (anon) de ese proyecto
//   CUPONES_LLAVE     la llave que da Control de cupones en Accesos › Integraciones › Conectar Caja financiera
//   CUPONES_DESDE     fecha (AAAA-MM-DD) desde la que impactan los tickets en las CC

const CAJA_URL = "https://aauyrjwytyxabjxyaech.supabase.co";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const { CUPONES_URL, CUPONES_ANON_KEY, CUPONES_LLAVE, CUPONES_DESDE } = process.env;
  if (!CUPONES_URL || !CUPONES_ANON_KEY || !CUPONES_LLAVE || !CUPONES_DESDE) {
    return res.status(200).json({ configurado: false });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(CUPONES_DESDE)) {
    return res.status(500).json({ error: "CUPONES_DESDE tiene que ser una fecha AAAA-MM-DD" });
  }
  try {
    // ¿Quien llama tiene sesión en Caja financiera? Lo confirma Supabase de Caja.
    const auth = String(req.headers.authorization || "");
    const apikey = String(req.headers["x-caja-apikey"] || "");
    if (!auth.startsWith("Bearer ") || !apikey) return res.status(401).json({ error: "Sin sesión" });
    const yo = await fetch(`${CAJA_URL}/auth/v1/user`, { headers: { Authorization: auth, apikey } });
    if (!yo.ok) return res.status(401).json({ error: "Sesión inválida" });

    const r = await fetch(`${CUPONES_URL.replace(/\/+$/, "")}/rest/v1/rpc/api_caja`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: CUPONES_ANON_KEY, Authorization: `Bearer ${CUPONES_ANON_KEY}` },
      body: JSON.stringify({ p_token: CUPONES_LLAVE, p_desde: CUPONES_DESDE }),
    });
    const data = await r.json();
    if (!r.ok) return res.status(502).json({ error: data?.message || "Control de cupones no respondió" });
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ configurado: true, ...data });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
