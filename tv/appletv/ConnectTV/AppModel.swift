import Foundation

@MainActor
final class AppModel: ObservableObject {
    enum Phase { case loading, login, home }

    @Published var phase: Phase = .loading
    @Published private(set) var channels: [Channel] = []
    @Published private(set) var groups: [ChannelGroup] = []
    @Published var errorMessage: String?
    @Published private(set) var busy = false
    @Published private(set) var savedUser = ""

    private var token: String?
    private var expires = Date.distantPast
    private var started = false

    /// Abre direto na lista de canais se ja houver login salvo.
    func start() async {
        guard !started else { return }
        started = true
        guard let c = Keychain.load() else { phase = .login; return }
        savedUser = c.user
        do {
            try await enter(user: c.user, pass: c.pass)
        } catch {
            if case APIError.invalidLogin = error { Keychain.clear() }
            errorMessage = Self.message(error)
            phase = .login
        }
    }

    func signIn(user: String, pass: String) async {
        let u = user.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !u.isEmpty, !pass.isEmpty else { errorMessage = "Informe usuário e senha."; return }
        busy = true
        errorMessage = nil
        defer { busy = false }
        do {
            try await enter(user: u, pass: pass)
        } catch {
            errorMessage = Self.message(error)
        }
    }

    func signOut() {
        Keychain.clear()
        token = nil
        expires = .distantPast
        channels = []
        groups = []
        errorMessage = nil
        phase = .login
    }

    func reloadChannels() async throws {
        let list = try await ConnectAPI.channels(token: try await validToken())
        var order: [String] = []
        var byGroup: [String: [Channel]] = [:]
        for c in list {
            if byGroup[c.group] == nil { order.append(c.group) }
            byGroup[c.group, default: []].append(c)
        }
        channels = list
        groups = order.map { ChannelGroup(name: $0, channels: byGroup[$0] ?? []) }
    }

    /// A API nao renova token: renovar = logar de novo com a senha guardada.
    func validToken(force: Bool = false) async throws -> String {
        if !force, let t = token, expires > Date().addingTimeInterval(120) { return t }
        guard let c = Keychain.load() else { throw APIError.noSession }
        let s = try await ConnectAPI.login(user: c.user, pass: c.pass)
        token = s.token
        expires = s.expires
        return s.token
    }

    private func enter(user: String, pass: String) async throws {
        let s = try await ConnectAPI.login(user: user, pass: pass)
        token = s.token
        expires = s.expires
        Keychain.save(user: user, pass: pass)
        savedUser = user
        try await reloadChannels()
        phase = .home
    }

    static func message(_ error: Error) -> String {
        (error as? LocalizedError)?.errorDescription ?? "Algo deu errado. Tente novamente."
    }
}
