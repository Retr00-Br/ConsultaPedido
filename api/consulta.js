import { encryptField } from "./_lib/crypto.js";

function escapeHtml(v = "") {
  return String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatDateOnly(value = "") {
  return String(value || "").trim().slice(0, 10);
}

async function fetchHistoricoLancamentos(supabaseUrl, serviceRoleKey) {
  const endpoint =
    `${supabaseUrl}/rest/v1/inputs_lancados` +
    `?select=data_busca,pedido,nota,observacoes,possui_canhoto,voltar_estoque` +
    `&order=data_busca.desc,created_at.desc&limit=50`;

  const resp = await fetch(endpoint, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
  });

  if (!resp.ok) {
    return { rows: [], error: await resp.text() };
  }
  const rows = await resp.json();
  return { rows: Array.isArray(rows) ? rows : [], error: null };
}

function renderHistoricoOobHtml(rows, error = null) {
  const rowsHtml = rows
    .map(
      (r) => `
      <tr class="border-t border-slate-800">
        <td class="p-2.5 font-mono">${escapeHtml(formatDateOnly(r.data_busca))}</td>
        <td class="p-2.5">${escapeHtml(r.pedido)}</td>
        <td class="p-2.5 font-mono">${escapeHtml(r.nota)}</td>
        <td class="p-2.5">${escapeHtml(r.observacoes)}</td>
        <td class="p-2.5">${escapeHtml(r.possui_canhoto)}</td>
        <td class="p-2.5">${escapeHtml(r.voltar_estoque)}</td>
      </tr>`
    )
    .join("");

  return `
    <section id="historico-lancamentos" hx-swap-oob="outerHTML" class="mt-5 space-y-2.5">
      <div class="flex items-center justify-between">
        <h2 class="text-base font-semibold text-slate-100">Histórico de Lançamentos</h2>
        <span class="text-xs text-slate-400">Data no formato DATE (sem hora)</span>
      </div>
      ${
        error
          ? `<p class="text-rose-400 text-sm">Erro ao carregar histórico: ${escapeHtml(error)}</p>`
          : rows.length === 0
            ? `<p class="text-slate-400 text-sm">Nenhum lançamento registrado ainda.</p>`
            : `
              <div class="overflow-x-auto rounded border border-slate-800">
                <table class="w-full text-sm text-left">
                  <thead class="bg-slate-900 text-slate-300">
                    <tr>
                      <th class="p-2.5">DATA DA BUSCA</th>
                      <th class="p-2.5">PEDIDO</th>
                      <th class="p-2.5">NOTAS</th>
                      <th class="p-2.5">OBSERVAÇÕES</th>
                      <th class="p-2.5">Possui Canhoto</th>
                      <th class="p-2.5">Voltar P/ Estoque</th>
                    </tr>
                  </thead>
                  <tbody id="linhas-historico">${rowsHtml}</tbody>
                </table>
              </div>`
      }
    </section>
  `;
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");

  const pedido = String(req.query?.pedido || "").trim();
  if (!pedido) {
    return res.status(400).send("<p class='text-rose-400'>Informe o número do pedido.</p>");
  }

  const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const keyB64 = (process.env.AES_KEY_B64 || "").trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return res
      .status(500)
      .send("<p class='text-rose-400'>SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configuradas na Vercel.</p>");
  }

  const endpoint =
    `${supabaseUrl}/rest/v1/base_pedidos_nf` +
    `?select=pedido,nota,possui_romaneio,possui_canhoto,voltar_estoque` +
    `&pedido=eq.${encodeURIComponent(pedido)}&order=nota.asc`;

  const resp = await fetch(endpoint, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
  });

  if (!resp.ok) {
    const errText = await resp.text();
    return res
      .status(500)
      .send(`<p class='text-rose-400'>Erro ao consultar Supabase (${resp.status}): ${escapeHtml(errText)}</p>`);
  }

  const linhas = await resp.json();
  if (!Array.isArray(linhas) || linhas.length === 0) {
    const { rows, error } = await fetchHistoricoLancamentos(supabaseUrl, serviceRoleKey);
    return res
      .status(200)
      .send(
        `<p class='text-rose-400'>Pedido <b>${escapeHtml(pedido)}</b> não encontrado no banco.</p>` +
          renderHistoricoOobHtml(rows, error)
      );
  }

  const rowsHtml = linhas
    .map((l) => {
      const nota = String(l.nota || "").trim();
      const obs = l.possui_romaneio ? "Possui Romaneio" : "Não Possui Romaneio";
      const canhoto = l.possui_canhoto ? "Possui canhoto no sistema" : "Não possui canhoto";
      const voltar = l.voltar_estoque ? "Sim" : "Não";
      const notaCifrada = keyB64 ? encryptField(keyB64, nota) : "";

      return `
        <tr class="border-t border-slate-800">
          <td class="p-2.5">${escapeHtml(pedido)}</td>
          <td class="p-2.5 font-mono" title="${escapeHtml(notaCifrada)}">${escapeHtml(nota)}</td>
          <td class="p-2.5">${escapeHtml(obs)}</td>
          <td class="p-2.5">${escapeHtml(canhoto)}</td>
          <td class="p-2.5">${escapeHtml(voltar)}</td>
          <td class="p-2.5">
            <form hx-post="/api/lancar" hx-target="#historico-lancamentos" hx-swap="outerHTML">
              <input type="hidden" name="pedido" value="${escapeHtml(pedido)}" />
              <input type="hidden" name="nota" value="${escapeHtml(nota)}" />
              <input type="hidden" name="observacoes" value="${escapeHtml(obs)}" />
              <input type="hidden" name="possui_canhoto" value="${escapeHtml(canhoto)}" />
              <input type="hidden" name="voltar_estoque" value="${escapeHtml(voltar)}" />
              <input type="hidden" name="nota_cifrada" value="${escapeHtml(notaCifrada)}" />
              <button type="submit" class="px-3 py-1 rounded bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300">
                Lançar
              </button>
            </form>
          </td>
        </tr>`;
    })
    .join("");

  const { rows, error } = await fetchHistoricoLancamentos(supabaseUrl, serviceRoleKey);
  const historicoOobHtml = renderHistoricoOobHtml(rows, error);

  return res.status(200).send(`
    <div class="overflow-x-auto rounded border border-slate-800">
      <table class="w-full text-sm text-left">
        <thead class="bg-slate-900 text-slate-300">
          <tr>
            <th class="p-2.5">PEDIDO</th>
            <th class="p-2.5">NOTAS</th>
            <th class="p-2.5">OBSERVAÇÕES</th>
            <th class="p-2.5">Possui Canhoto</th>
            <th class="p-2.5">Voltar P/ Estoque</th>
            <th class="p-2.5">AÇÃO</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    ${historicoOobHtml}
  `);
}