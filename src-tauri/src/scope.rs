use serde_json::{json, Value};
use std::net::{IpAddr, Ipv4Addr};
use std::path::{Component, Path, PathBuf};
use url::Url;

pub const SCOPE_TYPES: &[(&str, &str, &str)] = &[
    ("local", "Local loopback", "localhost, 127.0.0.1, ::1, *.test"),
    ("domain", "Domain", "example.com (subdomains are included)"),
    ("ip", "IP address", "192.0.2.10"),
    ("cidr", "CIDR range", "192.0.2.0/24"),
    ("url", "URL / origin", "https://app.example.com (path prefix is allowed)"),
    ("path", "Local path", "C:\\labs\\target or /home/me/labs/target"),
    ("username", "Username", "octocat"),
    ("email", "Email address", "analyst@example.com"),
    ("image", "Container image", "nginx:latest or ghcr.io/org/image"),
];

pub fn scope_types() -> Vec<Value> {
    SCOPE_TYPES
        .iter()
        .map(|(id, label, hint)| json!({ "id": id, "label": label, "hint": hint }))
        .collect()
}

pub fn is_scope_type(id: &str) -> bool {
    SCOPE_TYPES.iter().any(|(candidate, _, _)| *candidate == id)
}

pub fn allowed_scope_types(target_mode: &str) -> Vec<&'static str> {
    match target_mode {
        "network" => vec!["local", "domain", "ip", "cidr", "url"],
        "domain" => vec!["local", "domain", "url"],
        "url" => vec!["local", "domain", "url"],
        "path" => vec!["path"],
        "username" => vec!["username"],
        "email" => vec!["email"],
        "image" => vec!["image"],
        _ => Vec::new(),
    }
}

pub fn normalize_domain(value: &str) -> String {
    let lower = value.trim().to_lowercase();
    let stripped = lower.strip_prefix("*.").unwrap_or(&lower);
    stripped.trim_end_matches('.').to_string()
}

pub fn normalize_host(value: &str) -> String {
    let raw = value.trim().to_lowercase();
    if raw.is_empty() {
        return raw;
    }

    if raw.starts_with("http://") || raw.starts_with("https://") {
        if let Ok(url) = Url::parse(&raw) {
            if let Some(host) = url.host_str() {
                return host.to_string();
            }
        }
    }

    if raw.starts_with('[') {
        if let Some(end) = raw.find(']') {
            return raw[1..end].to_string();
        }
    }

    if raw.matches(':').count() == 1 {
        if let Some((name, port)) = raw.rsplit_once(':') {
            if !name.is_empty() && !port.is_empty() && port.chars().all(|c| c.is_ascii_digit()) {
                return name.to_string();
            }
        }
    }

    raw
}

pub fn is_loopback(host: &str) -> bool {
    let host = normalize_host(host);
    if host.is_empty() {
        return false;
    }
    if host == "localhost"
        || host == "localhost.localdomain"
        || host == "::1"
        || host == "0:0:0:0:0:0:0:1"
        || host == "host.docker.internal"
    {
        return true;
    }
    if host.starts_with("127.") {
        return true;
    }
    host.ends_with(".localhost") || host.ends_with(".test")
}

fn ipv4_to_u32(ip: &str) -> Option<u32> {
    ip.parse::<Ipv4Addr>().ok().map(u32::from)
}

pub fn ipv4_in_cidr(ip: &str, cidr: &str) -> bool {
    let Some((base, prefix_text)) = cidr.split_once('/') else {
        return false;
    };
    let Ok(prefix) = prefix_text.parse::<u8>() else {
        return false;
    };
    if prefix > 32 {
        return false;
    }
    let (Some(ip_int), Some(base_int)) = (ipv4_to_u32(ip), ipv4_to_u32(base)) else {
        return false;
    };
    if prefix == 0 {
        return true;
    }
    let mask = u32::MAX << (32 - prefix);
    (ip_int & mask) == (base_int & mask)
}

fn domain_matches(scope_domain: &str, target_host: &str) -> bool {
    let scope = normalize_domain(scope_domain);
    let host = normalize_domain(target_host);
    !scope.is_empty() && !host.is_empty() && (host == scope || host.ends_with(&format!(".{scope}")))
}

fn url_matches(scope_value: &str, target_value: &str) -> bool {
    let Ok(scope_url) = Url::parse(scope_value) else {
        return false;
    };
    let Ok(target_url) = Url::parse(target_value) else {
        return domain_matches(
            scope_url.host_str().unwrap_or(""),
            &normalize_host(target_value),
        );
    };
    if target_url.scheme() != "http" && target_url.scheme() != "https" {
        return false;
    }
    if !domain_matches(
        scope_url.host_str().unwrap_or(""),
        target_url.host_str().unwrap_or(""),
    ) {
        return false;
    }
    let scope_path = scope_url.path().trim_end_matches('/');
    if scope_path.is_empty() || scope_path == "/" {
        return true;
    }
    let target_path = target_url.path();
    target_path == scope_path || target_path.starts_with(&format!("{scope_path}/"))
}

fn lexical_normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Prefix(_) | Component::RootDir => out.push(component.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            Component::Normal(part) => out.push(part),
        }
    }
    out
}

fn normalize_path(value: &str) -> PathBuf {
    lexical_normalize(Path::new(value))
}

fn path_matches(scope_path: &str, target_path: &str) -> bool {
    let scope = normalize_path(scope_path);
    let target = normalize_path(target_path);
    if scope.as_os_str().is_empty() || target.as_os_str().is_empty() {
        return false;
    }
    let mut scope_text = scope.to_string_lossy().to_string();
    let mut target_text = target.to_string_lossy().to_string();
    if cfg!(windows) {
        scope_text = scope_text.to_lowercase();
        target_text = target_text.to_lowercase();
    }
    if target_text == scope_text {
        return true;
    }
    let separator = std::path::MAIN_SEPARATOR;
    let prefix = if scope_text.ends_with(separator) {
        scope_text.clone()
    } else {
        format!("{scope_text}{separator}")
    };
    target_text.starts_with(&prefix)
}

fn image_matches(scope_image: &str, target_image: &str) -> bool {
    let scope = scope_image.trim().to_lowercase();
    let target = target_image.trim().to_lowercase();
    if scope.is_empty() || target.is_empty() {
        return false;
    }
    target == scope
        || target.starts_with(&format!("{scope}:"))
        || target.starts_with(&format!("{scope}@"))
}

fn valid_domain(value: &str) -> bool {
    if value.is_empty() || value.len() > 253 {
        return false;
    }
    value.split('.').all(|label| {
        !label.is_empty()
            && label.len() <= 63
            && !label.starts_with('-')
            && !label.ends_with('-')
            && label
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-')
    })
}

fn valid_image(value: &str) -> bool {
    let (name_part, digest) = match value.split_once('@') {
        Some((name, digest)) => (name, Some(digest)),
        None => (value, None),
    };
    if let Some(digest) = digest {
        let Some(hex) = digest.strip_prefix("sha256:") else {
            return false;
        };
        if hex.len() != 64 || !hex.chars().all(|c| c.is_ascii_hexdigit()) {
            return false;
        }
    }

    let last_slash = name_part.rfind('/').map(|index| index + 1).unwrap_or(0);
    let (name, tag) = match name_part[last_slash..].rfind(':') {
        Some(offset) => {
            let colon = last_slash + offset;
            (&name_part[..colon], Some(&name_part[colon + 1..]))
        }
        None => (name_part, None),
    };

    if name.is_empty()
        || !name
            .chars()
            .next()
            .is_some_and(|c| c.is_ascii_alphanumeric())
        || !name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '/' | '-'))
    {
        return false;
    }
    if let Some(tag) = tag {
        if tag.is_empty()
            || !tag
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        {
            return false;
        }
    }
    true
}

pub fn validate_scope_value(scope_type: &str, value: &str) -> Result<String, String> {
    if !is_scope_type(scope_type) {
        return Err("Choose a valid scope type.".into());
    }
    if scope_type == "local" {
        return Ok("loopback".into());
    }

    let raw = value.trim();
    if raw.is_empty() {
        return Err("Scope value is required.".into());
    }

    match scope_type {
        "domain" => {
            let domain = normalize_domain(raw);
            if domain.contains('/') || domain.contains(':') || domain.contains(' ') {
                return Err("Enter a bare domain, for example example.com.".into());
            }
            if !valid_domain(&domain) {
                return Err("That does not look like a valid domain.".into());
            }
            Ok(domain)
        }
        "ip" => raw
            .parse::<IpAddr>()
            .map(|_| raw.to_string())
            .map_err(|_| "Enter a valid IPv4 or IPv6 address.".into()),
        "cidr" => {
            let parts: Vec<&str> = raw.split('/').collect();
            if parts.len() != 2 || parts[0].is_empty() || parts[1].is_empty() {
                return Err("Enter a CIDR range, for example 192.0.2.0/24.".into());
            }
            let ip: IpAddr = parts[0]
                .parse()
                .map_err(|_| "The network address in the CIDR is invalid.".to_string())?;
            let prefix: u8 = parts[1]
                .parse()
                .map_err(|_| "The CIDR prefix length is invalid.".to_string())?;
            let max = if ip.is_ipv4() { 32 } else { 128 };
            if prefix > max {
                return Err("The CIDR prefix length is invalid.".into());
            }
            Ok(raw.to_string())
        }
        "url" => {
            let parsed = Url::parse(raw)
                .map_err(|_| "Enter a full URL, for example https://app.example.com.".to_string())?;
            if parsed.scheme() != "http" && parsed.scheme() != "https" {
                return Err("Only http:// and https:// URLs are supported.".into());
            }
            if !parsed.username().is_empty() || parsed.password().is_some() {
                return Err("Do not embed credentials in a scope URL.".into());
            }
            let path = parsed.path().trim_end_matches('/');
            Ok(format!("{}{}", parsed.origin().ascii_serialization(), path))
        }
        "path" => {
            if !Path::new(raw).is_absolute() {
                return Err("Enter an absolute path to a file or directory.".into());
            }
            Ok(normalize_path(raw).to_string_lossy().to_string())
        }
        "username" => {
            if raw.is_empty()
                || raw.len() > 64
                || !raw
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
            {
                return Err(
                    "Usernames may contain letters, numbers, dots, hyphens, and underscores.".into(),
                );
            }
            Ok(raw.to_lowercase())
        }
        "email" => {
            let lower = raw.to_lowercase();
            let valid = lower
                .rsplit_once('@')
                .is_some_and(|(local, domain)| {
                    !local.is_empty() && domain.contains('.') && valid_domain(domain)
                })
                && !lower.chars().any(char::is_whitespace);
            if !valid {
                return Err("Enter a valid email address.".into());
            }
            Ok(lower)
        }
        "image" => {
            let image = raw.to_lowercase();
            if !valid_image(&image) {
                return Err("Enter a container image reference, for example nginx:latest.".into());
            }
            Ok(image)
        }
        _ => Err("Unsupported scope type.".into()),
    }
}

#[derive(Debug, Clone)]
pub struct MatchResult {
    pub ok: bool,
    pub reason: Option<String>,
}

impl MatchResult {
    fn yes() -> Self {
        Self {
            ok: true,
            reason: None,
        }
    }

    fn no(reason: impl Into<String>) -> Self {
        Self {
            ok: false,
            reason: Some(reason.into()),
        }
    }
}

pub fn target_matches_scope(scope_type: &str, scope_value: &str, target: &str) -> MatchResult {
    let raw_target = target.trim();
    if raw_target.is_empty() {
        return MatchResult::no("A target is required for this tool.");
    }
    if !is_scope_type(scope_type) {
        return MatchResult::no("The selected scope is invalid.");
    }

    let host = normalize_host(raw_target);

    match scope_type {
        "local" => {
            if is_loopback(&host) {
                MatchResult::yes()
            } else {
                MatchResult::no("The local scope only covers loopback and reserved local names. Add a domain, IP, CIDR, or URL scope for this target.")
            }
        }
        "domain" => {
            if domain_matches(scope_value, &host) {
                MatchResult::yes()
            } else {
                MatchResult::no(format!(
                    "Target \"{host}\" is outside the authorized domain scope \"{scope_value}\"."
                ))
            }
        }
        "ip" => {
            let scope_ip = scope_value.parse::<IpAddr>().ok();
            let host_ip = host.parse::<IpAddr>().ok();
            if scope_value.contains(':') || host.contains(':') {
                if scope_value.eq_ignore_ascii_case(&host) {
                    return MatchResult::yes();
                }
                return MatchResult::no(format!(
                    "Target \"{host}\" is not the authorized IP \"{scope_value}\"."
                ));
            }
            let Some(host_ip) = host_ip else {
                return MatchResult::no(
                    "This IP scope requires an IP address target, not a hostname.",
                );
            };
            if Some(host_ip) == scope_ip {
                MatchResult::yes()
            } else {
                MatchResult::no(format!(
                    "Target \"{host}\" is not the authorized IP \"{scope_value}\"."
                ))
            }
        }
        "cidr" => {
            let Some((network, _)) = scope_value.split_once('/') else {
                return MatchResult::no("The CIDR scope is invalid.");
            };
            if network.parse::<Ipv4Addr>().is_err() {
                return MatchResult::no(
                    "Only IPv4 CIDR matching is supported. Use an exact IPv6 IP scope instead.",
                );
            }
            if host.parse::<Ipv4Addr>().is_err() {
                return MatchResult::no("This CIDR scope requires an IPv4 target.");
            }
            if ipv4_in_cidr(&host, scope_value) {
                MatchResult::yes()
            } else {
                MatchResult::no(format!(
                    "Target \"{host}\" is outside the authorized CIDR \"{scope_value}\"."
                ))
            }
        }
        "url" => {
            if url_matches(scope_value, raw_target) {
                MatchResult::yes()
            } else {
                MatchResult::no(format!(
                    "Target \"{raw_target}\" is outside the authorized URL scope \"{scope_value}\"."
                ))
            }
        }
        "path" => {
            if path_matches(scope_value, raw_target) {
                MatchResult::yes()
            } else {
                MatchResult::no(format!(
                    "Target \"{raw_target}\" is outside the authorized path \"{scope_value}\"."
                ))
            }
        }
        "username" => {
            if raw_target.eq_ignore_ascii_case(scope_value) {
                MatchResult::yes()
            } else {
                MatchResult::no(format!(
                    "Target username \"{raw_target}\" does not match the authorized username \"{scope_value}\"."
                ))
            }
        }
        "email" => {
            if raw_target.eq_ignore_ascii_case(scope_value) {
                MatchResult::yes()
            } else {
                MatchResult::no(format!(
                    "Target email \"{raw_target}\" does not match the authorized email \"{scope_value}\"."
                ))
            }
        }
        "image" => {
            if image_matches(scope_value, raw_target) {
                MatchResult::yes()
            } else {
                MatchResult::no(format!(
                    "Image \"{raw_target}\" is outside the authorized image scope \"{scope_value}\"."
                ))
            }
        }
        _ => MatchResult::no("Unsupported scope type."),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn loopback_and_host_normalization() {
        assert_eq!(normalize_host("HTTPS://App.Example.com:8443/x"), "app.example.com");
        assert_eq!(normalize_host("[::1]:8080"), "::1");
        assert_eq!(normalize_host("example.com:443"), "example.com");
        assert!(is_loopback("127.0.0.1"));
        assert!(is_loopback("app.test"));
        assert!(!is_loopback("example.com"));
        assert!(!is_loopback("localhost.example.com"));
    }

    #[test]
    fn cidr_matching() {
        assert!(ipv4_in_cidr("192.0.2.1", "192.0.2.0/24"));
        assert!(ipv4_in_cidr("192.0.2.255", "192.0.2.0/24"));
        assert!(!ipv4_in_cidr("192.0.3.1", "192.0.2.0/24"));
        assert!(ipv4_in_cidr("10.0.0.1", "0.0.0.0/0"));
        assert!(ipv4_in_cidr("10.0.0.1", "10.0.0.1/32"));
        assert!(!ipv4_in_cidr("10.0.0.2", "10.0.0.1/32"));
    }

    #[test]
    fn scope_validation() {
        assert_eq!(validate_scope_value("local", "").unwrap(), "loopback");
        assert_eq!(
            validate_scope_value("domain", " Example.COM. ").unwrap(),
            "example.com"
        );
        assert_eq!(
            validate_scope_value("domain", "*.example.com").unwrap(),
            "example.com"
        );
        assert!(validate_scope_value("domain", "https://example.com").is_err());
        assert!(validate_scope_value("ip", "999.1.1.1").is_err());
        assert_eq!(
            validate_scope_value("cidr", "192.0.2.0/24").unwrap(),
            "192.0.2.0/24"
        );
        assert!(validate_scope_value("cidr", "192.0.2.0/33").is_err());
        assert_eq!(
            validate_scope_value("url", "https://App.Example.com/portal/").unwrap(),
            "https://app.example.com/portal"
        );
        assert!(validate_scope_value("url", "ftp://example.com").is_err());
        assert!(validate_scope_value("url", "https://user:pass@example.com").is_err());
        assert!(validate_scope_value("username", "bad user").is_err());
        assert_eq!(
            validate_scope_value("email", "Analyst@Example.COM").unwrap(),
            "analyst@example.com"
        );
        assert!(validate_scope_value("email", "a@b").is_err());
        assert_eq!(
            validate_scope_value("image", "NGINX:Latest").unwrap(),
            "nginx:latest"
        );
        assert!(validate_scope_value("image", "bad image").is_err());

        let absolute = std::env::temp_dir().join("hackdeck-scope-test");
        assert!(validate_scope_value("path", absolute.to_string_lossy().as_ref()).is_ok());
        assert!(validate_scope_value("path", "relative/labs").is_err());
    }

    #[test]
    fn target_matching() {
        assert!(target_matches_scope("local", "loopback", "http://localhost:8080/app").ok);
        assert!(!target_matches_scope("local", "loopback", "example.com").ok);
        assert!(target_matches_scope("domain", "example.com", "api.example.com").ok);
        assert!(!target_matches_scope("domain", "example.com", "notexample.com").ok);
        assert!(target_matches_scope("ip", "192.0.2.10", "192.0.2.10:443").ok);
        assert!(!target_matches_scope("ip", "192.0.2.10", "192.0.2.11").ok);
        assert!(target_matches_scope("cidr", "192.0.2.0/24", "192.0.2.9").ok);
        assert!(!target_matches_scope("cidr", "192.0.2.0/24", "192.0.3.9").ok);
        assert!(target_matches_scope(
            "url",
            "https://app.example.com/portal",
            "https://app.example.com/portal/dashboard"
        )
        .ok);
        assert!(!target_matches_scope(
            "url",
            "https://app.example.com/portal",
            "https://app.example.com/other"
        )
        .ok);
        assert!(target_matches_scope("username", "octocat", "OctoCat").ok);
        assert!(target_matches_scope("email", "analyst@example.com", "Analyst@Example.com").ok);
        assert!(target_matches_scope("image", "nginx", "nginx:latest").ok);
        assert!(!target_matches_scope("image", "nginx", "httpd:latest").ok);

        let root = std::env::temp_dir().join("hackdeck-path-scope");
        let child = root.join("nested").join("file.txt");
        assert!(target_matches_scope("path", root.to_string_lossy().as_ref(), child.to_string_lossy().as_ref()).ok);
        let sibling = std::env::temp_dir().join("hackdeck-path-scope-other").join("file.txt");
        assert!(!target_matches_scope("path", root.to_string_lossy().as_ref(), sibling.to_string_lossy().as_ref()).ok);
        assert!(Path::new(&root).is_absolute());
    }
}
