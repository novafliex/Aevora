//! Private event transport. No public resource enumeration, docs or fixed port.
use salvo::{conn::Acceptor, prelude::*};
use tokio::sync::OnceCell;

static PORT: OnceCell<u16> = OnceCell::const_new();

/// Bind before disclosing the endpoint. Concurrent first subscribers share one listener.
/// A failed bind leaves the cell empty so the next request can retry.
pub async fn event_port() -> std::io::Result<u16> {
    PORT.get_or_try_init(bind).await.copied()
}

async fn bind() -> std::io::Result<u16> {
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], 0));
    let acceptor = TcpListener::new(addr)
        .try_bind()
        .await
        .map_err(std::io::Error::other)?;
    let port = acceptor
        .holdings()
        .first()
        .and_then(|h| h.local_addr.port())
        .filter(|port| *port != 0)
        .ok_or_else(|| std::io::Error::other("Missing local event endpoint"))?;
    let router = Router::with_path("events").get(crate::server::events::events_ws);
    tokio::spawn(async move { Server::new(acceptor).serve(router).await });
    Ok(port)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn concurrent_subscribers_share_one_loopback_listener() {
        let (a, b) = tokio::join!(event_port(), event_port());
        let port = a.unwrap();
        assert_eq!(port, b.unwrap());
        let client = reqwest::Client::builder().no_proxy().build().unwrap();
        for (route, status) in [("events", 403), ("resources/themes", 404), ("api-doc", 404)] {
            let response = client
                .get(format!("http://127.0.0.1:{port}/{route}"))
                .send()
                .await
                .unwrap();
            assert_eq!(response.status().as_u16(), status);
        }
        let response = client
            .get(format!("http://127.0.0.1:{port}/events"))
            .header("Origin", "http://tauri.localhost")
            .send()
            .await
            .unwrap();
        assert_eq!(response.status().as_u16(), 401);
    }
}
