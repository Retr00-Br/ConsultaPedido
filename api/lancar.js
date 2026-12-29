function escapeHtml(v = "") {
  return String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).send("Método não permitido");
  }

  const body = req.body || {};
  const hojeSemHora = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  const payload = {
    data_busca: hojeSemHora,
    pedido: String(body.pedido || "").trim(),
    nota: String(body.nota || "").trim(),
    rua_pallet: String(body.rua_pallet || "").trim() || "Não Informado",
    observacoes: String(body.observacoes || "").trim(),
    possui_canhoto: String(body.possui_canhoto || "").trim(),
    voltar_estoque: String(body.voltar_estoque || "").trim(),
    payload_cifrado: String(body.nota_cifrada || "").trim(),
  };

  const url = `${process.env.SUPABASE_URL}/rest/v1/inputs_lancados`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    return res
      .status(500)
      .send(`<span class="text-rose-400">Erro Supabase: ${escapeHtml(errText)}</span>`);
  }

  return res
    .status(200)
    .send(
      `Gravado no Supabase: Pedido <b>${escapeHtml(payload.pedido)}</b> | NF <b>${escapeHtml(payload.nota)}</b> | Data <b>${escapeHtml(hojeSemHora)}</b>.`
    );
}