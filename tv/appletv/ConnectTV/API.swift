import Foundation

/// Canal ja filtrado (sem conteudo adulto) e pronto para exibir.
struct Channel: Identifiable, Hashable {
    let id: String          // uid do canal na API
    let name: String
    let number: String
    let hls: String         // caminho do playlist HLS (relativo a API)
    let logo: URL?
    let group: String

    var label: String { number.isEmpty ? name : "\(number)  \(name)" }
}

struct ChannelGroup: Identifiable {
    let name: String
    let channels: [Channel]
    var id: String { name }
}

enum APIError: LocalizedError {
    case offline, invalidLogin, noSession, server(Int), unexpected

    var errorDescription: String? {
        switch self {
        case .offline: return "Sem conexão. Verifique a internet da Apple TV."
        case .invalidLogin: return "Usuário ou senha inválidos."
        case .noSession: return "Sessão expirada. Entre novamente."
        case .server(let code): return "Serviço indisponível (\(code)). Tente novamente."
        case .unexpected: return "Resposta inesperada do servidor."
        }
    }
}

/// Mesma API usada pelo app web e pela Roku:
/// POST /auth {username,password,location} -> {token, rtoken, lifetime}
/// GET /channels?t=<token>
/// Stream: <hls do canal>&t=<token>
enum ConnectAPI {
    static let base = "https://tv.cnnct.net.br"

    private static let session: URLSession = {
        let c = URLSessionConfiguration.default
        c.timeoutIntervalForRequest = 20
        return URLSession(configuration: c)
    }()

    static func login(user: String, pass: String) async throws -> (token: String, expires: Date) {
        var req = URLRequest(url: URL(string: base + "/auth")!)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue("app", forHTTPHeaderField: "x-app-type")
        let body: [String: Any] = [
            "username": user,
            "password": pass,
            "location": ["latitude": NSNull(), "longitude": NSNull()],
        ]
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, code) = try await send(req)
        if code == 401 || code == 403 { throw APIError.invalidLogin }
        guard (200..<300).contains(code) else { throw APIError.server(code) }
        guard let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let token = j["token"] as? String, !token.isEmpty else { throw APIError.unexpected }
        let lifetime = (j["lifetime"] as? NSNumber)?.doubleValue ?? 18000
        return (token, jwtExpiry(token) ?? Date().addingTimeInterval(lifetime))
    }

    static func channels(token: String) async throws -> [Channel] {
        var req = URLRequest(url: URL(string: base + "/channels?t=" + escape(token))!)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        let (data, code) = try await send(req)
        if code == 401 { throw APIError.noSession }
        guard (200..<300).contains(code) else { throw APIError.server(code) }
        guard let arr = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { throw APIError.unexpected }
        return arr.compactMap(parse)
    }

    static func streamURL(_ c: Channel, token: String) -> URL? {
        let path = c.hls.hasPrefix("http") ? c.hls : base + c.hls
        return URL(string: path + (path.contains("?") ? "&" : "?") + "t=" + escape(token))
    }

    // MARK: - auxiliares

    private static func parse(_ c: [String: Any]) -> Channel? {
        let status = text(c["status"])
        let hls = text(c["hls"])
        let uid = text(c["uid"])
        guard status.isEmpty || status == "on", !hls.isEmpty, !uid.isEmpty else { return nil }
        var group = "Connect TV"
        if let cats = c["categories_names"] as? [[String: Any]],
           let n = cats.first?["name"] as? String, !n.isEmpty { group = n }
        let rating = Double(text(c["rating"])) ?? 0
        // conteudo adulto fica fora do app (politica das lojas), igual ao app web e a Roku
        guard group.lowercased() != "adultos", rating < 18 else { return nil }
        let l = text(c["logo"])
        let logo: URL? = l.isEmpty ? nil
            : URL(string: l.hasPrefix("http") ? l : base + (l.hasPrefix("/") ? l : "/" + l))
        return Channel(id: uid, name: text(c["name"]), number: text(c["number"]), hls: hls, logo: logo, group: group)
    }

    private static func text(_ v: Any?) -> String {
        switch v {
        case let s as String: return s
        case let n as NSNumber: return n.stringValue
        default: return ""
        }
    }

    private static func escape(_ s: String) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return s.addingPercentEncoding(withAllowedCharacters: allowed) ?? s
    }

    private static func send(_ req: URLRequest) async throws -> (Data, Int) {
        do {
            let (d, r) = try await session.data(for: req)
            return (d, (r as? HTTPURLResponse)?.statusCode ?? 0)
        } catch {
            throw APIError.offline
        }
    }

    private static func jwtExpiry(_ t: String) -> Date? {
        let parts = t.split(separator: ".")
        guard parts.count > 1 else { return nil }
        var s = String(parts[1]).replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while s.count % 4 != 0 { s += "=" }
        guard let d = Data(base64Encoded: s),
              let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
              let exp = (j["exp"] as? NSNumber)?.doubleValue else { return nil }
        return Date(timeIntervalSince1970: exp)
    }
}
