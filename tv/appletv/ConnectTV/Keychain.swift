import Foundation
import Security

/// Guarda usuario e senha do assinante no Keychain da Apple TV, para renovar o token (5h) sozinho.
enum Keychain {
    private static let base: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "br.com.telecomconnect.tv.login",
        kSecAttrAccount as String: "assinante",
    ]

    static func save(user: String, pass: String) {
        guard let data = try? JSONEncoder().encode([user, pass]) else { return }
        SecItemDelete(base as CFDictionary)
        var add = base
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(add as CFDictionary, nil)
    }

    static func load() -> (user: String, pass: String)? {
        var q = base
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess,
              let data = out as? Data,
              let v = try? JSONDecoder().decode([String].self, from: data), v.count == 2 else { return nil }
        return (v[0], v[1])
    }

    static func clear() {
        SecItemDelete(base as CFDictionary)
    }
}
