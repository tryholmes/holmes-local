import Foundation

struct AuthUser: Equatable, Decodable {
    let id: String
    let name: String
    let email: String
}

struct AuthFailure: LocalizedError, Equatable {
    let message: String
    var errorDescription: String? { message }
}

extension Notification.Name {
    /// Posted after Settings signs the user out; AppDelegate shows sign in again.
    static let holmesDidSignOut = Notification.Name("HolmesDidSignOut")
}

/// Email and password accounts on the Holmes server. Signing in is required to
/// use Holmes; the session is stored, so this only asks once per Mac.
@MainActor
final class AuthService: ObservableObject {
    static let shared = AuthService()

    @Published private(set) var currentUser: AuthUser?
    @Published private(set) var isWorking = false

    private static let lastEmailKey = "HolmesCloud.lastSignedInEmail"

    var isSignedIn: Bool { currentUser != nil }

    /// Restores the session stored on a previous launch. Returns true when the
    /// user is signed in. Offline with a stored session counts as signed in so
    /// Holmes still works without a connection; only the server saying the
    /// session is over signs the user out.
    @discardableResult
    func restoreSession() async -> Bool {
        guard HolmesCloud.sessionToken != nil else {
            currentUser = nil
            return false
        }
        do {
            let data = try await HolmesCloud.send("GET", "auth/session")
            remember(try JSONDecoder().decode(AccountAnswer.self, from: data).user)
            return true
        } catch let error as HolmesCloudError where error.status == 401 {
            HolmesCloud.sessionToken = nil
            currentUser = nil
            return false
        } catch {
            let email = UserDefaults.standard.string(forKey: Self.lastEmailKey) ?? ""
            currentUser = AuthUser(id: "", name: "", email: email)
            return true
        }
    }

    func signIn(email: String, password: String) async throws {
        try validate(mode: .signIn, name: "", email: email, password: password)
        isWorking = true
        defer { isWorking = false }
        try await authenticate("auth/signin", ["email": normalized(email), "password": password], mode: .signIn)
    }

    func signUp(name: String, email: String, password: String) async throws {
        try validate(mode: .createAccount, name: name, email: email, password: password)
        isWorking = true
        defer { isWorking = false }
        try await authenticate("auth/signup", [
            "name": name.trimmingCharacters(in: .whitespacesAndNewlines),
            "email": normalized(email),
            "password": password,
        ], mode: .createAccount)
    }

    func signOut() async {
        do {
            try await HolmesCloud.send("DELETE", "auth/session")
        } catch {
            print("[Auth] Remote sign out failed, clearing the local session anyway: \(error.localizedDescription)")
        }
        HolmesCloud.sessionToken = nil
        currentUser = nil
    }

    // MARK: Helpers

    private func validate(mode: AuthMode, name: String, email: String, password: String) throws {
        if let problem = AuthValidation.problem(mode: mode, name: name, email: email, password: password) {
            throw AuthFailure(message: problem)
        }
    }

    private func normalized(_ email: String) -> String {
        email.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private struct AccountAnswer: Decodable { let user: AuthUser }
    private struct SessionAnswer: Decodable { let token: String; let user: AuthUser }

    private func authenticate(_ path: String, _ fields: [String: String], mode: AuthMode) async throws {
        do {
            let data = try await HolmesCloud.send("POST", path, body: JSONEncoder().encode(fields))
            let answer = try JSONDecoder().decode(SessionAnswer.self, from: data)
            HolmesCloud.sessionToken = answer.token
            remember(answer.user)
        } catch {
            throw Self.failure(for: error, mode: mode)
        }
        HolmesCloud.sendSignInEvent()
    }

    private func remember(_ user: AuthUser) {
        UserDefaults.standard.set(user.email, forKey: Self.lastEmailKey)
        currentUser = user
    }

    nonisolated static func failure(for error: Error, mode: AuthMode) -> AuthFailure {
        if let failure = error as? AuthFailure { return failure }
        if let answer = error as? HolmesCloudError {
            return AuthFailure(message: AuthErrorMessages.message(code: answer.status, type: answer.type, mode: mode))
        }
        if error is DecodingError { return AuthFailure(message: AuthErrorMessages.generic) }
        // Anything else never got an answer from the server.
        return AuthFailure(message: AuthErrorMessages.offline)
    }
}
