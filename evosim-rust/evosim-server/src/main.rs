#[tokio::main]
async fn main() {
    let bind = std::env::args().nth(1).unwrap_or_else(|| "127.0.0.1:7331".to_string());
    if let Err(error) = evosim_server::listen(&bind).await {
        eprintln!("{error}");
        std::process::exit(1);
    }
}
