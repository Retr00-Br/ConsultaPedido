use axum::{
    extract::{Form, Query, State},
    response::{Html, IntoResponse},
};
use chrono::Local;
use serde::Deserialize;
use std::sync::Arc;

use crate::{config::AppConfig, sheets::LinhaCruzada, supabase};

#[derive(Clone)]
pub struct AppState {
    pub http: reqwest::Client,
    pub config: AppConfig,
    pub bases: Arc<std::collections::HashMap<String, Vec<LinhaCruzada>>>,
}

#[derive(Deserialize)]
pub struct ConsultaQuery {
    pub pedido: Option<String>,
}

#[derive(Deserialize)]
pub struct LancarForm {
    pub pedido: String,
    pub nota: String,
    pub rua_pallet: Option<String>,
    pub observacoes: String,
    pub possui_canhoto: String,
    pub voltar_estoque: String,
    pub nota_cifrada: String,
}

fn escape_html(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

pub async fn home() -> impl IntoResponse {
    Html(include_str!("../templates/layout.html"))
}

pub async fn ui_consulta() -> impl IntoResponse {
    Html(include_str!("../templates/consulta_partial.html"))
}

pub async fn api_consulta(
    State(state): State<AppState>,
    Query(q): Query<ConsultaQuery>,
) -> impl IntoResponse {
    let pv = q.pedido.unwrap_or_default().trim().to_string();
    let Some(linhas) = state.bases.get(&pv) else {
        return Html(format!(
            "<p class='text-rose-400'>Pedido <b>{}</b> não encontrado em DadosPedidos.</p>",
            escape_html(&pv)
        ));
    };

    let mut html = String::from(
        "<div class='overflow-x-auto rounded border border-slate-800'><table class='w-full text-sm text-left'><thead class='bg-slate-900 text-slate-300'><tr><th class='p-2.5'>PEDIDO</th><th class='p-2.5'>NOTAS</th><th class='p-2.5'>RUA DO PALLET</th><th class='p-2.5'>OBSERVAÇÕES</th><th class='p-2.5'>Possui Canhoto</th><th class='p-2.5'>Voltar P/ Estoque</th><th class='p-2.5'>Ação</th></tr></thead><tbody>",
    );

    for l in linhas {
        html.push_str(&format!(
            "<tr class='border-t border-slate-800'>\
             <td class='p-2.5'>{ped}</td>\
             <td class='p-2.5 font-mono' title='{cif}'>{nf}</td>\
             <td class='p-2.5'><form hx-post='/api/lancar' hx-target='#status-lancamento' class='flex gap-2'>\
             <input type='hidden' name='pedido' value='{ped}'/>\
             <input type='hidden' name='nota' value='{nf}'/>\
             <input type='hidden' name='observacoes' value='{obs}'/>\
             <input type='hidden' name='possui_canhoto' value='{can}'/>\
             <input type='hidden' name='voltar_estoque' value='{vol}'/>\
             <input type='hidden' name='nota_cifrada' value='{cif}'/>\
             <input name='rua_pallet' placeholder='Ex.: RUA 05-09' class='px-2 py-1 rounded bg-slate-900 border border-slate-700 w-36'/></td>\
             <td class='p-2.5'>{obs}</td>\
             <td class='p-2.5'>{can}</td>\
             <td class='p-2.5'>{vol}</td>\
             <td class='p-2.5'><button type='submit' class='px-3 py-1 rounded bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300'>Lançar</button></form></td>\
             </tr>",
            ped = escape_html(&l.pedido),
            nf = escape_html(&l.nota),
            cif = escape_html(&l.nota_cifrada),
            obs = escape_html(&l.observacoes),
            can = escape_html(&l.possui_canhoto),
            vol = escape_html(&l.voltar_estoque),
        ));
    }

    html.push_str("</tbody></table></div><div id='status-lancamento' class='mt-3 text-emerald-400 text-sm'></div>");
    Html(html)
}

pub async fn api_lancar(
    State(state): State<AppState>,
    Form(f): Form<LancarForm>,
) -> impl IntoResponse {
    let hoje_sem_hora = Local::now().format("%Y-%m-%d").to_string();
    let rua = f
        .rua_pallet
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Não Informado".to_string());

    let payload = supabase::NovoInputPayload {
        data_busca: hoje_sem_hora.clone(),
        pedido: f.pedido.trim().to_string(),
        nota: f.nota.trim().to_string(),
        rua_pallet: rua,
        observacoes: f.observacoes,
        possui_canhoto: f.possui_canhoto,
        voltar_estoque: f.voltar_estoque,
        payload_cifrado: f.nota_cifrada,
    };

    match supabase::inserir_input(
        &state.http,
        &state.config.supabase_url,
        &state.config.service_role_key,
        &payload,
    )
    .await
    {
        Ok(_) => Html(format!(
            "Gravado no Supabase: Pedido <b>{}</b> | NF <b>{}</b> | Data <b>{}</b>.",
            escape_html(&payload.pedido),
            escape_html(&payload.nota),
            escape_html(&hoje_sem_hora)
        )),
        Err(e) => Html(format!(
            "<span class='text-rose-400'>Erro: {}</span>",
            escape_html(&e)
        )),
    }
}

pub async fn ui_central(State(state): State<AppState>) -> impl IntoResponse {
    let template = include_str!("../templates/central_partial.html");
    match supabase::listar_inputs(
        &state.http,
        &state.config.supabase_url,
        &state.config.service_role_key,
    )
    .await
    {
        Err(e) => Html(format!(
            "<p class='text-rose-400'>Erro ao carregar Central: {}</p>",
            escape_html(&e)
        )),
        Ok(rows) => {
            let mut rows_html = String::new();
            for r in rows {
                rows_html.push_str(&format!(
                    "<tr class='border-t border-slate-800'>\
                     <td class='p-2.5'>{dt}</td>\
                     <td class='p-2.5'>{ped}</td>\
                     <td class='p-2.5'>{nf}</td>\
                     <td class='p-2.5'>{rua}</td>\
                     <td class='p-2.5'>{obs}</td>\
                     <td class='p-2.5'>{can}</td>\
                     <td class='p-2.5'>{vol}</td>\
                     </tr>",
                    dt = escape_html(&r.data_busca),
                    ped = escape_html(&r.pedido),
                    nf = escape_html(&r.nota),
                    rua = escape_html(r.rua_pallet.as_deref().unwrap_or("Não Informado")),
                    obs = escape_html(&r.observacoes),
                    can = escape_html(&r.possui_canhoto),
                    vol = escape_html(&r.voltar_estoque),
                ));
            }
            Html(template.replace("{{ROWS_HTML}}", &rows_html))
        }
    }
}