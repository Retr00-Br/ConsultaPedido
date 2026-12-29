use base64::{engine::general_purpose::STANDARD, Engine};
use std::path::PathBuf;

#[derive(Clone, Debug)]
pub struct AppConfig {
    pub supabase_url: String,
    pub service_role_key: String,
    pub chave_aes_b64: String,
    pub data_dir: PathBuf,
    pub port: u16,
    pub allowed_origin: String,
}

impl AppConfig {
    pub fn from_env() -> Result<Self, String> {
        dotenvy::dotenv().ok();

        let supabase_url = std::env::var("SUPABASE_URL")
            .map_err(|_| "SUPABASE_URL ausente no ambiente".to_string())?
            .trim()
            .trim_end_matches('/')
            .to_string();

        let service_role_key = std::env::var("SUPABASE_SERVICE_ROLE_KEY")
            .map_err(|_| "SUPABASE_SERVICE_ROLE_KEY ausente no ambiente".to_string())?
            .trim()
            .to_string();

        let chave_aes_b64 = std::env::var("AES_KEY_B64")
            .map_err(|_| "AES_KEY_B64 ausente no ambiente".to_string())?
            .trim()
            .to_string();

        let raw_key = STANDARD
            .decode(&chave_aes_b64)
            .map_err(|e| format!("AES_KEY_B64 inválida (Base64): {e}"))?;
        if raw_key.len() != 32 {
            return Err(format!(
                "AES_KEY_B64 deve decodificar para 32 bytes (recebido: {})",
                raw_key.len()
            ));
        }

        let data_dir = PathBuf::from(
            std::env::var("DATA_DIR").unwrap_or_else(|_| "data".to_string()),
        );

        let port = std::env::var("PORT")
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(8080);

        let allowed_origin = std::env::var("ALLOWED_ORIGIN")
            .unwrap_or_else(|_| "https://consultapedido.vercel.app".to_string());

        Ok(Self {
            supabase_url,
            service_role_key,
            chave_aes_b64,
            data_dir,
            port,
            allowed_origin,
        })
    }
}