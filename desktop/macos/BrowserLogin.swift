import AppKit
import AuthenticationServices
import WebKit

// Keep the OAuth pages in the system authentication browser. The callback is
// scoped to this ASWebAuthenticationSession, without a global URL handler.
@MainActor
final class BrowserLogin: NSObject, WKScriptMessageHandlerWithReply, ASWebAuthenticationPresentationContextProviding {
    weak var window: NSWindow?
    var origin: URL?
    private var session: ASWebAuthenticationSession?
    static let scheme = "dexguitar-auth"

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        window!
    }

    static func startURL(_ fields: [String:String]) -> URL? {
        guard let provider=fields["provider"], ["google","github"].contains(provider),
              let language=fields["language"], ["zh","en"].contains(language),
              let key=fields["key"], key.utf8.count==87,
              key.range(of:"^B[a-zA-Z0-9_-]{86}$",options:.regularExpression) != nil else { return nil }
        var page=URLComponents(string:"https://dexguitar-b75da6e13d.firebaseapp.com/mac-login.html")!
        page.fragment="provider=\(provider)&language=\(language)&key=\(key)"
        return page.url
    }

    static func response(_ url: URL) -> String? {
        let prefix=scheme+"://complete/"
        guard url.absoluteString.hasPrefix(prefix) else { return nil }
        let text=String(url.absoluteString.dropFirst(prefix.count))
        guard (124...16384).contains(text.utf8.count),
              text.range(of:"^[a-zA-Z0-9_-]+$",options:.regularExpression) != nil else { return nil }
        return text
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.name=="dexSignIn", message.frameInfo.isMainFrame, let origin, window != nil,
              let url=message.frameInfo.request.url, url.scheme=="http", url.host=="127.0.0.1",
              url.port==origin.port, url.path=="/", message.frameInfo.securityOrigin.host==origin.host,
              message.frameInfo.securityOrigin.port==origin.port,
              let fields=message.body as? [String:String], let page=Self.startURL(fields),
              session==nil else { replyHandler(nil,"Invalid sign-in request"); return }
        let flow=ASWebAuthenticationSession(url:page,callbackURLScheme:Self.scheme){ [weak self] url,error in
            DispatchQueue.main.async {
                self?.session=nil
                if let url, let sealed=Self.response(url) {
                    replyHandler(sealed,nil)
                    self?.window?.makeKeyAndOrderFront(nil)
                } else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                    replyHandler("cancelled",nil)
                } else {
                    replyHandler(nil,"Browser sign-in failed")
                }
            }
        }
        session=flow
        flow.presentationContextProvider=self
        if !flow.start() {
            session=nil
            replyHandler(nil,"Cannot open the sign-in browser")
        }
    }
}
