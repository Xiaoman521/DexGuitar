import Foundation

@main
struct TestBrowserLogin {
    @MainActor static func main() {
        var fields=["provider":"google","language":"zh","key":"B"+String(repeating:"a", count:86)]
        for provider in ["google","github"] {
            fields["provider"]=provider
            let url=BrowserLogin.startURL(fields)!
            assert(url.host=="dexguitar-b75da6e13d.firebaseapp.com" && url.path=="/mac-login.html")
            assert(url.scheme=="https" && url.query==nil && url.fragment!.contains("provider="+provider))
        }
        for key in fields.keys {
            var invalid=fields
            invalid[key]="wrong&return=https://example.org"
            assert(BrowserLogin.startURL(invalid)==nil)
        }
        let packet=String(repeating:"a",count:180)
        assert(BrowserLogin.response(URL(string:"dexguitar-auth://complete/"+packet)!)==packet)
        for prefix in ["https://complete/", "dexguitar-auth://other/", "dexguitar-auth://complete/?key="] {
            assert(BrowserLogin.response(URL(string:prefix+packet)!)==nil)
        }
        print("Mac login route checks passed")
    }
}
