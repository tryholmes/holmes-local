import Foundation

/// An answer from the Holmes server that isn't a success. `type` is a stable
/// name such as "user_invalid_credentials"; AuthErrorMessages words it.
struct HolmesCloudError: Error, Equatable {
    let status: Int
    let type: String?
}

/// The only network service Holmes talks to besides the local model: the
/// Holmes server on Vercel (holmes/cloud/vercel), for the account and a tiny
/// usage count. What is counted is exactly `DeviceFacts.trackBody`: an install
/// id, the Holmes and macOS versions, the Mac model, region and locale.
/// Screen, voice and task content never leave this Mac.
enum HolmesCloud {
    static let endpoint = URL(string: "https://holmes-analytics.vercel.app/api")!

    /// Never caches, so an account answer can't be stale or left on disk.
    private static let session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 20
        return URLSession(configuration: configuration)
    }()

    private static let throttle = InstallPingThrottle(store: UserDefaultsCloudStore())

    static var installID: String { throttle.installID }

    // MARK: Device facts

    static var deviceFacts: DeviceFacts {
        let os = ProcessInfo.processInfo.operatingSystemVersion
        return DeviceFacts(
            holmesVersion: DeviceFacts.normalized(
                Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String),
            macosVersion: DeviceFacts.formatOSVersion(
                major: os.majorVersion, minor: os.minorVersion, patch: os.patchVersion),
            macModel: macModel(),
            region: DeviceFacts.normalized(Locale.current.region?.identifier),
            locale: DeviceFacts.normalized(Locale.current.identifier)
        )
    }

    private static func macModel() -> String {
        var size = 0
        guard sysctlbyname("hw.model", nil, &size, nil, 0) == 0, size > 0 else { return "unknown" }
        var bytes = [CChar](repeating: 0, count: size)
        guard sysctlbyname("hw.model", &bytes, &size, nil, 0) == 0 else { return "unknown" }
        return DeviceFacts.modelString(fromSysctlBytes: bytes)
    }

    // MARK: Events

    /// Fire and forget. Sends once per install, then at most once a day. A
    /// failure is only logged; the next launch tries again.
    static func sendInstallPing() {
        Task.detached(priority: .utility) {
            await throttle.runIfDue { await track(event: "install") }
        }
    }

    /// Fire and forget, after a successful sign in or account creation.
    static func sendSignInEvent() {
        Task.detached(priority: .utility) {
            _ = await track(event: "signin")
        }
    }

    @discardableResult
    static func track(event: String) async -> Bool {
        let body = deviceFacts.trackBody(event: event, installID: installID)
        do {
            try await send("POST", "track", body: Data(body.utf8))
            return true
        } catch {
            print("[HolmesCloud] \(event) event failed: \(error)")
            return false
        }
    }

    // MARK: Requests

    /// Sends one request, with the stored session token when there is one.
    /// Throws HolmesCloudError for an error answer, and URLError when the
    /// server can't be reached.
    @discardableResult
    static func send(_ method: String, _ path: String, body: Data? = nil) async throws -> Data {
        var request = URLRequest(url: endpoint.appendingPathComponent(path))
        request.httpMethod = method
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        if let token = sessionToken {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        let (data, response) = try await session.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let answer = try? JSONDecoder().decode(ErrorAnswer.self, from: data)
            throw HolmesCloudError(status: status, type: answer?.type)
        }
        return data
    }

    private struct ErrorAnswer: Decodable { let type: String? }

    // MARK: Stored session

    private static let sessionTokenKey = "HolmesCloud.sessionToken"

    /// Set while signed in. It stays across launches, so Holmes asks once per
    /// Mac and an offline launch doesn't lock a signed in user out.
    static var sessionToken: String? {
        get { UserDefaults.standard.string(forKey: sessionTokenKey) }
        set { UserDefaults.standard.set(newValue, forKey: sessionTokenKey) }
    }
}
