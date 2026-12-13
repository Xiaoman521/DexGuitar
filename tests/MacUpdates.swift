import Foundation

@main
struct TestMacUpdates {
    static func release(_ tag: String, draft: Bool = false, beta: Bool = false,
                        host: String = "github.com", state: String = "uploaded",
                        file: String = "DexGuitar-macOS-arm64.dmg", size: Int = 100) throws -> MacRelease {
        let json: [String: Any] = [
            "tag_name": tag, "draft": draft, "prerelease": beta,
            "body": "## 中文\n- **新指法**\n## English\nNew [fingering](https://example.org)",
            "assets": [["name": file, "state": state, "size": size,
                        "browser_download_url": "https://\(host)/Xiaoman521/DexGuitar/releases/download/\(tag)/\(file)"]]
        ]
        return try JSONDecoder().decode(MacRelease.self, from: JSONSerialization.data(withJSONObject: json))
    }

    static func main() throws {
        let consolidated = try release("v1.0")
        let same = try consolidated.update(installed: "1.0.0", skipped: nil, chinese: true)
        assert(same == nil)
        let first = try consolidated.update(installed: "0.9.0", skipped: nil, chinese: true)
        assert(first?.url.absoluteString.contains("/download/v1.0/") == true)
        let next = try release("v1.2.10")
        let update = try next.update(installed: "1.2.9", skipped: "1.2.8", chinese: true)
        assert(update?.version == "1.2.10" && update?.notes == "• 新指法")
        assert(update?.url.absoluteString == "https://github.com/Xiaoman521/DexGuitar/releases/download/v1.2.10/DexGuitar-macOS-arm64.dmg")
        let skipped = try next.update(installed: "1.2.9", skipped: "1.2.10", chinese: true)
        assert(skipped == nil)
        let manual = try next.update(installed: "1.2.9", skipped: nil, chinese: false)
        assert(manual?.notes == "• New fingering")
        for installed in ["1.2.10", "1.3.0", "2.0.0"] {
            let result = try next.update(installed: installed, skipped: nil, chinese: false)
            assert(result == nil)
        }
        for invalid in try [release("v2.0.0", draft: true), release("v2.0.0", beta: true),
                            release("v2.0.0-beta.1"), release("v2"), release("v2."), release("v2.0.0/../other"),
                            release("v2.0.0", file: "DexGuitar-Setup.zip"), release("v2.0.0", size: 0),
                            release("v2.0.0", state: "open"), release("v2.0.0", host: "example.org")] {
            do {
                _ = try invalid.update(installed: "1.2.9", skipped: nil, chinese: false)
                fatalError("Invalid or unavailable release was accepted")
            } catch is URLError {}
        }
        print("Mac update checks passed")
    }
}
