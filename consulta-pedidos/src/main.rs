use axum::{
    http::{HeaderValue, Method},
    routing::{get, post},
    Router,
};
use std::{net::SocketAddr, sync::Arc};
use tower_http::cors::CorsLayer;

mod config;
mod crypto;
mod handlers;
mod sheets;
mod supabase;

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt::init();

    let cfg = config::AppConfig::from_env().expect("Configuração inválida");
    let bases = sheets::carregar_bases(&cfg.data_dir, &cfg.chave_aes_b64)
        .expect("Falha ao carregar planilhas em DATA_DIR");

    let state = handlers::AppState {
        http: reqwest::Client::new(),
        config: cfg.clone(),
        bases: Arc::new(bases),
    };

    let cors = CorsLayer::new()
        .allow_origin(
            cfg.allowed_origin
                .parse::<HeaderValue>()
                .unwrap_or_else(|_| HeaderValue::from_static("https://consultapedido.vercel.app")),
        )
        .allow_methods([Method::GET, Method::POST]);

    let app = Router::new()
        .route("/", get(handlers::home))
        .route("/ui/consulta", get(handlers::ui_consulta))
        .route("/ui/central", get(handlers::ui_central))
        .route("/api/consulta", get(handlers::api_consulta))
        .route("/api/lancar", post(handlers::api_lancar))
        .layer(cors)
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], cfg.port));
    tracing::info!("ConsultaPedidos ouvindo em http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}