use serde::{Deserialize, Serialize};

#[derive(Serialize)]
pub struct NovoInputPayload {
    pub data_busca: String, // YYYY-MM-DD (DATE sem hora)
    pub pedido: String,
    pub nota: String,
    pub rua_pallet: String,
    pub observacoes: String,
    pub possui_canhoto: String,
    pub voltar_estoque: String,
    pub payload_cifrado: String,
}

#[derive(Deserialize, Serialize, Clone)]
pub struct InputGravado {
    pub data_busca: String,
    pub pedido: String,
    pub nota: String,
    pub rua_pallet: Option<String>,
    pub observacoes: String,
    pub possui_canhoto: String,
    pub voltar_estoque: String,
}

pub async fn inserir_input(
    client: &reqwest::Client,
    supabase_url: &str,
    service_role_key: &str,
    payload: &NovoInputPayload,
) -> Result<(), String> {
    let url = format!("{supabase_url}/rest/v1/inputs_lancados");
    let resp = client
        .post(&url)
        .header("apikey", service_role_key)
        .header("Authorization", format!("Bearer {service_role_key}"))
        .header("Content-Type", "application/json")
        .header("Prefer", "return=minimal")
        .json(payload)
        .send()
        .await
        .map_err(|e| format!("Falha no POST Supabase: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Supabase POST ({status}): {body}"));
    }
    Ok(())
}

pub async fn listar_inputs(
    client: &reqwest::Client,
    supabase_url: &str,
    service_role_key: &str,
) -> Result<Vec<InputGravado>, String> {
    let url = format!(
        "{supabase_url}/rest/v1/inputs_lancados?select=data_busca,pedido,nota,rua_pallet,observacoes,possui_canhoto,voltar_estoque&order=data_busca.desc,created_at.desc"
    );
    let resp = client
        .get(&url)
        .header("apikey", service_role_key)
        .header("Authorization", format!("Bearer {service_role_key}"))
        .send()
        .await
        .map_err(|e| format!("Falha no GET Supabase: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Supabase GET ({status}): {body}"));
    }

    resp.json::<Vec<InputGravado>>()
        .await
        .map_err(|e| format!("Erro ao desserializar Central: {e}"))
}