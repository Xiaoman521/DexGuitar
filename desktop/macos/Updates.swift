import AppKit

struct MacRelease: Decodable {
    private struct Asset: Decodable {
        let name, state, browser_download_url: String
        let size: Int
    }
    private let tag_name: String
    private let draft, prerelease: Bool
    private let assets: [Asset]
    private let body: String?
    #if arch(x86_64)
    private static let dmg = "DexGuitar-macOS-x86_64.dmg"
    #else
    private static let dmg = "DexGuitar-macOS-arm64.dmg"
    #endif
    private static let endpoint = URL(string: "https://api.github.com/repos/Xiaoman521/DexGuitar/releases/latest")!

    static func latest() async throws -> MacRelease {
        var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        request.setValue("DexGuitar-Mac", forHTTPHeaderField: "User-Agent")
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        let session = URLSession(configuration: .ephemeral)
        defer { session.finishTasksAndInvalidate() }
        let (data, response) = try await session.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200, response.url == endpoint else {
            throw URLError(.badServerResponse)
        }
        return try JSONDecoder().decode(MacRelease.self, from: data)
    }

    private func components(_ version: String) throws -> [Int] {
        let parts = version.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3 else { throw URLError(.cannotParseResponse) }
        return try parts.map { part in
            guard let value = Int(part), value >= 0, String(value) == part else {
                throw URLError(.cannotParseResponse)
            }
            return value
        }
    }

    struct Update {
        let version: String
        let url: URL
        let notes: String
    }

    // Only open an uploaded Apple Silicon DMG at the expected repository and tag.
    func update(installed: String, skipped: String?, chinese: Bool) throws -> Update? {
        guard !draft, !prerelease else { throw URLError(.badServerResponse) }
        let version = tag_name.hasPrefix("v") ? String(tag_name.dropFirst()) : tag_name
        // Public tags omit a zero patch number (v1.0), while app bundles use 1.0.0.
        let comparable = version.filter { $0 == "." }.count == 1 ? version + ".0" : version
        guard try components(installed).lexicographicallyPrecedes(components(comparable)),
              skipped != version else { return nil }
        let path = "https://github.com/Xiaoman521/DexGuitar/releases/download/\(tag_name)/\(Self.dmg)"
        guard let url = URL(string: path), assets.contains(where: {
            $0.name == Self.dmg && $0.state == "uploaded" && $0.size > 0 && $0.browser_download_url == path
        }) else { throw URLError(.resourceUnavailable) }

        // Prefer bullets in the selected language. Older releases used prose.
        let lines = (body ?? "").split(whereSeparator: \.isNewline).filter { line in
            !line.hasPrefix("#") && line.unicodeScalars.contains(where: { (0x4E00...0x9FFF).contains($0.value) }) == chinese
        }
        let bullets = lines.filter { $0.hasPrefix("- ") || $0.hasPrefix("* ") }
        let notes = (bullets.isEmpty ? lines.prefix(1) : bullets.prefix(3)).map { line in
            let text = String(line.dropFirst(bullets.isEmpty ? 0 : 2))
            let plain = (try? AttributedString(markdown: text)).map { String($0.characters) } ?? text
            return "• " + (plain.count > 110 ? String(plain.prefix(109)) + "…" : plain)
        }.joined(separator: "\n")
        return Update(version: version, url: url, notes: notes)
    }
}

@MainActor
final class MacUpdates: NSObject {
    private let skipKey = "skippedMacVersion"
    private var checking = false
    private var requestedByUser = false
    private weak var window: NSWindow?
    private var chinese: Bool {
        let preferred = UserDefaults.standard.dictionary(forKey: "communityPreferences")?["dexguitar-language"] as? String
        return (preferred ?? Locale.preferredLanguages.first ?? "en").hasPrefix("zh")
    }
    lazy var menuItem: NSMenuItem = {
        let item = NSMenuItem(title: "", action: #selector(checkManually), keyEquivalent: "")
        item.target = self
        return item
    }()

    func refreshMenu() {
        if requestedByUser {
            menuItem.title = chinese ? "正在检查更新…" : "Checking for Updates…"
        } else {
            menuItem.title = chinese ? "检查更新…" : "Check for Updates…"
        }
    }

    func start(in window: NSWindow) {
        self.window = window
        refreshMenu()
        #if !STUDIO_TEST
        check()
        #endif
    }

    @objc private func checkManually() {
        requestedByUser = true
        refreshMenu()
        check()
    }

    private func check() {
        guard !checking, let window else { return }
        checking = true
        Task {
            defer {
                checking = false
                requestedByUser = false
                refreshMenu()
            }
            do {
                let installed = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
                let release = try await MacRelease.latest()
                let skipped = requestedByUser ? nil : UserDefaults.standard.string(forKey: skipKey)
                if let update = try release.update(installed: installed, skipped: skipped, chinese: chinese) {
                    present(update, in: window)
                } else if requestedByUser {
                    message(chinese ? "DexGuitar \(installed) 已是最新版本。" : "DexGuitar \(installed) is up to date.")
                }
            } catch {
                // A failed background check must never interrupt practice or sign-in.
                if requestedByUser {
                    message(chinese ? "暂时无法从 GitHub 获取 Mac 更新，请稍后重试。" : "Couldn’t check GitHub for a Mac update. Try again later.")
                }
            }
        }
    }

    private func message(_ text: String) {
        guard let window else { return }
        let alert = NSAlert()
        alert.messageText = text
        alert.addButton(withTitle: chinese ? "好" : "OK")
        alert.beginSheetModal(for: window)
    }

    private func present(_ update: MacRelease.Update, in window: NSWindow) {
        let alert = NSAlert()
        alert.messageText = chinese ? "发现新版本 DexGuitar \(update.version)" : "DexGuitar \(update.version) is available"
        let hint = chinese
            ? "下载后请退出 DexGuitar，打开 .dmg，将新版拖到「应用程序」并替换旧版。"
            : "After downloading, quit DexGuitar, open the .dmg and drag the new app into Applications to replace the old one."
        alert.informativeText = update.notes.isEmpty ? hint : update.notes + "\n\n" + hint
        alert.addButton(withTitle: chinese ? "立即更新" : "Update Now")
        alert.addButton(withTitle: chinese ? "稍后提醒" : "Remind Me Later").keyEquivalent = "\u{1b}"
        alert.addButton(withTitle: chinese ? "跳过此版本" : "Skip This Version")
        alert.beginSheetModal(for: window) { response in
            switch response {
            case .alertFirstButtonReturn:
                if !NSWorkspace.shared.open(update.url) {
                    self.message(self.chinese ? "无法打开下载链接，请访问 DexGuitar 官网下载。" : "Couldn’t open the download. Visit the DexGuitar website to download it.")
                }
            case .alertThirdButtonReturn:
                UserDefaults.standard.set(update.version, forKey: self.skipKey)
            case .alertSecondButtonReturn:
                // A manual check lets the user restore reminders for a skipped version.
                UserDefaults.standard.removeObject(forKey: self.skipKey)
            default:
                break
            }
        }
    }
}
