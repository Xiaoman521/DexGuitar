import AppKit
import WebKit
import Foundation

final class Studio: NSObject, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, WKScriptMessageHandler {
    var window:NSWindow!
    var container:NSView!
    var view:WKWebView!
    let worker=Process()
    private let updates=MacUpdates()
    private let login=BrowserLogin()
    var origin:URL?
    var stopping=false
    private var downloads=[ObjectIdentifier:(URL,URL)]()

    func applicationDidFinishLaunching(_ note:Notification){
        let menu=NSMenu()
        let mainItem=NSMenuItem(),main=NSMenu(title:"DexGuitar")
        main.addItem(withTitle:"About DexGuitar",action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)),keyEquivalent:"")
        main.addItem(updates.menuItem)
        main.addItem(.separator())
        main.addItem(withTitle:"Quit DexGuitar",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        menu.addItem(mainItem);mainItem.submenu=main
        let item=NSMenuItem(),edit=NSMenu(title:"Edit")
        for (name,key) in [("Undo","z"),("Cut","x"),("Copy","c"),("Paste","v"),("Select All","a")]{
            edit.addItem(withTitle:name,action:Selector(name.replacingOccurrences(of:" ",with:"").prefix(1).lowercased()+name.replacingOccurrences(of:" ",with:"").dropFirst()+":"),keyEquivalent:key)
        }
        menu.addItem(item);item.submenu=edit
        let win=NSMenuItem(),wm=NSMenu(title:"Window")
        wm.addItem(withTitle:"Minimize",action:#selector(NSWindow.miniaturize(_:)),keyEquivalent:"m")
        wm.addItem(withTitle:"Close",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        menu.addItem(win);win.submenu=wm
        NSApp.mainMenu=menu
        let cfg=WKWebViewConfiguration()
        cfg.mediaTypesRequiringUserActionForPlayback=[]
        cfg.userContentController.add(self,name:"dexPreferences")
        #if !STUDIO_TEST
        cfg.userContentController.addScriptMessageHandler(login,contentWorld:.page,name:"dexSignIn")
        #endif
        let size=NSScreen.main?.visibleFrame.size ?? NSSize(width:1400,height:910)
        let frame=NSRect(x:0,y:0,width:min(1520,size.width-36),height:min(960,size.height-55))
        window=NSWindow(contentRect:frame,styleMask:[.titled,.closable,.resizable,.miniaturizable],backing:.buffered,defer:false)
        window.title="DexGuitar"
        window.appearance=NSAppearance(named:.darkAqua)
        window.titlebarAppearsTransparent=false
        window.minSize=NSSize(width:840,height:620)
        window.delegate=self
        login.window=window
        window.center();window.setFrameAutosaveName("DexGuitarDesktop")
        let host=NSView(frame:window.contentLayoutRect)
        host.autoresizingMask=[.width,.height]
        window.contentView=host
        container=host
        view=WKWebView(frame:host.bounds,configuration:cfg)
        view.uiDelegate=self;view.navigationDelegate=self
        view.underPageBackgroundColor=NSColor(white:0.07,alpha:1)
        view.translatesAutoresizingMaskIntoConstraints=false
        view.additionalSafeAreaInsets=NSEdgeInsets()
        if #available(macOS 26.0, *) {
            view.obscuredContentInsets=NSEdgeInsets()
        }
        host.addSubview(view)
        NSLayoutConstraint.activate([
            view.leadingAnchor.constraint(equalTo:host.leadingAnchor),
            view.trailingAnchor.constraint(equalTo:host.trailingAnchor),
            view.topAnchor.constraint(equalTo:host.topAnchor),
            view.bottomAnchor.constraint(equalTo:host.bottomAnchor)
        ])
        window.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)
        syncWebViewLayout()
        view.loadHTMLString("<body style='background:#101311;color:#bef878;font:600 24px -apple-system;display:grid;place-items:center'>DexGuitar　·　Starting Studio…</body>",baseURL:nil)
        start()
        updates.start(in:window)
    }

    private func syncWebViewLayout(){
        guard let host=container, let webView=view else{return}
        webView.additionalSafeAreaInsets=NSEdgeInsets()
        if #available(macOS 26.0, *) {
            webView.obscuredContentInsets=NSEdgeInsets()
        }
        host.needsLayout=true
        host.layoutSubtreeIfNeeded()
        webView.needsLayout=true
        webView.layoutSubtreeIfNeeded()
    }
    func windowDidResize(_ notification:Notification){ syncWebViewLayout() }
    func windowDidEndLiveResize(_ notification:Notification){ syncWebViewLayout() }
    func windowDidEnterFullScreen(_ notification:Notification){ syncWebViewLayout() }
    func windowDidExitFullScreen(_ notification:Notification){ syncWebViewLayout() }
    func windowDidChangeBackingProperties(_ notification:Notification){ syncWebViewLayout() }
    func windowDidChangeScreen(_ notification:Notification){ syncWebViewLayout() }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!){ syncWebViewLayout() }

    func start(){
        guard let resources=Bundle.main.resourceURL else{return}
        let python=resources.appendingPathComponent("Python")
        worker.executableURL=python.appendingPathComponent("bin/python3.12")
        worker.currentDirectoryURL=resources
        var args=["-B","-I",resources.appendingPathComponent("tools/studio.py").path,"--port","0"]
        #if STUDIO_TEST
        args.append("--emulators")
        #endif
        worker.arguments=args
        var env=ProcessInfo.processInfo.environment
        env["SSL_CERT_FILE"]=python.appendingPathComponent("lib/python3.12/site-packages/certifi/cacert.pem").path
        env["PATH"]="/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin"
        worker.environment=env
        let output=Pipe()
        worker.standardOutput=output
        worker.terminationHandler={ [weak self] _ in
            DispatchQueue.main.async {
                if let app=self,!app.stopping {app.failed()}
            }
        }
        do {try worker.run()} catch {failed();return}
        DispatchQueue.global().async{[weak self] in
            let data=output.fileHandleForReading.availableData
            let prefix="Studio at http://127.0.0.1:"
            let line=String(decoding:data,as:UTF8.self).trimmingCharacters(in:.whitespacesAndNewlines)
            guard line.hasPrefix(prefix),let port=Int(line.dropFirst(prefix.count)),
                  let url=URL(string:"http://127.0.0.1:\(port)/") else {return}
            DispatchQueue.main.async{
                self?.origin=url
                self?.login.origin=url
                self?.restorePreferences(port)
                self?.view.load(URLRequest(url:url))
            }
            _ = output.fileHandleForReading.readDataToEndOfFile()
        }
    }
    // The local Studio port changes at launch. Preserve only display preferences
    // and per-account public bookmark IDs. Never carry a login across ports.
    private let prefName="communityPreferences"
    private func restorePreferences(_ port:Int){
        let prefs=UserDefaults.standard.dictionary(forKey:prefName) ?? [:]
        guard let data=try? JSONSerialization.data(withJSONObject:prefs),
              let json=String(data:data,encoding:.utf8) else{return}
        let source="""
        if(location.origin==='http://127.0.0.1:\(port)' && location.pathname==='/'){
            for(const [key,value] of Object.entries(\(json)))localStorage.setItem(key,value);
        }
        """
        let script=WKUserScript(source:source,injectionTime:.atDocumentStart,forMainFrameOnly:true)
        view.configuration.userContentController.addUserScript(script)
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage){
        guard message.name=="dexPreferences",message.frameInfo.isMainFrame,
              let url=message.frameInfo.request.url,let origin=origin,
              url.scheme==origin.scheme,url.host==origin.host,url.port==origin.port,url.path=="/",
              let args=message.body as? [String:String],
              let key=args["key"],let value=args["value"],value.utf8.count<=64000 else{return}
        switch key {
        case "dexguitar-language":guard ["en","zh"].contains(value) else{return}
        case "dexguitar-layout":guard ["grid","list"].contains(value) else{return}
        default:
            guard key.range(of:"^dexguitar-saved:[a-zA-Z0-9_-]{1,128}$",options:.regularExpression) != nil,
                  let ids=try? JSONDecoder().decode([String].self,from:Data(value.utf8)),
                  ids.allSatisfy({$0.range(of:"^[a-zA-Z0-9-]{1,40}$",options:.regularExpression) != nil}) else{return}
        }
        var prefs=UserDefaults.standard.dictionary(forKey:prefName) ?? [:]
        prefs[key]=value
        UserDefaults.standard.set(prefs,forKey:prefName)
        if key=="dexguitar-language" {updates.refreshMenu()}
    }
    func failed(){
        view.loadHTMLString("<body style='background:#101311;color:#eee;font:16px -apple-system;padding:12%'><h1>DexGuitar</h1><p>Could not start Studio. Check your internet connection and reopen the app.</p><p>请检查网络后重新启动练习室。</p></body>",baseURL:nil)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
    func applicationWillTerminate(_ notification:Notification){
        stopping=true
        if worker.isRunning {worker.terminate()}
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        guard let url=action.request.url else{decisionHandler(.cancel);return}
        if action.shouldPerformDownload && ["blob","data"].contains(url.scheme ?? "") {decisionHandler(.download);return}
        if url.scheme=="about" || (url.scheme=="http" && url.host=="127.0.0.1" && url.port==origin?.port && origin != nil) {
            decisionHandler(.allow);return
        }
        if action.navigationType == .linkActivated && (url.scheme=="https" || url.scheme=="codex"){NSWorkspace.shared.open(url)}
        decisionHandler(.cancel)
    }
    func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping([URL]?)->Void){
        let panel=NSOpenPanel()
        panel.allowsMultipleSelection=false;panel.canChooseDirectories=false;panel.canChooseFiles=true
        panel.beginSheetModal(for:window){completionHandler($0 == .OK ? panel.urls:nil)}
    }
    func webView(_ webView:WKWebView,runJavaScriptConfirmPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping(Bool)->Void){
        let panel=NSAlert()
        panel.messageText="DexGuitar";panel.informativeText=message
        panel.addButton(withTitle:"OK");panel.addButton(withTitle:"Cancel")
        panel.beginSheetModal(for:window){completionHandler($0 == .alertFirstButtonReturn)}
    }
    func webView(_ webView:WKWebView,navigationAction:WKNavigationAction,didBecome download:WKDownload){download.delegate=self}
    func download(_ download:WKDownload,decideDestinationUsing response:URLResponse,suggestedFilename:String,completionHandler:@escaping(URL?)->Void){
        let panel=NSSavePanel()
        panel.nameFieldStringValue=(suggestedFilename as NSString).lastPathComponent
        panel.beginSheetModal(for:window){answer in
            guard answer == .OK,let url=panel.url else{completionHandler(nil);return}
            let temp=url.deletingLastPathComponent().appendingPathComponent(".dex-"+UUID().uuidString)
            self.downloads[ObjectIdentifier(download)]=(temp,url);completionHandler(temp)
        }
    }
    func downloadDidFinish(_ download:WKDownload){
        guard let (from,to)=downloads.removeValue(forKey:ObjectIdentifier(download)) else{return}
        let fm=FileManager.default
        do {
            if fm.fileExists(atPath:to.path){_ = try fm.replaceItemAt(to,withItemAt:from)}
            else {try fm.moveItem(at:from,to:to)}
        }catch{NSApp.presentError(error)}
    }
    func download(_ download:WKDownload,didFailWithError error:Error,resumeData:Data?){
        if let (from,_)=downloads.removeValue(forKey:ObjectIdentifier(download)){
            try? FileManager.default.removeItem(at:from);NSApp.presentError(error)
        }
    }
}
@main
enum DexGuitar {
    @MainActor static func main(){
        let app=NSApplication.shared
        let delegate=Studio()
        app.setActivationPolicy(.regular);app.delegate=delegate
        withExtendedLifetime(delegate){app.run()}
    }
}
