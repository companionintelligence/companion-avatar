import UIKit
import Capacitor
import WebKit

// Serve the signed entry document with its usual origin. Routing the first navigation
// through the custom scheme can stall WebKit for seconds before it starts any scripts.
// All subresources and later navigations (including Reload app) stay with Capacitor.
private final class StudioWebView: WKWebView {
    var initialDocument: URL?

    override func load(_ request: URLRequest) -> WKNavigation? {
        guard let file = initialDocument else { return super.load(request) }
        initialDocument = nil
        guard request.httpMethod == "GET", let url = request.url,
              url.absoluteString == "capacitor://localhost" || url.absoluteString == "capacitor://localhost/",
              let html = try? Data(contentsOf: file) else {
            return super.load(request)
        }
        return super.load(html, mimeType: "text/html", characterEncodingName: "utf-8", baseURL: url)
            ?? super.load(request)
    }
}

// Capacitor 8 asks iOS synchronously about two optional networking plugins
// during document injection. On cold starts WebKit can stall in that IPC
// before the first line of the app runs. Both flags are already known here.
private final class StudioController: CAPBridgeViewController {
    weak var startup: StudioStartup?
    private var skipPluginProbes = false
    private var entryDocument: URL?

    override func webViewConfiguration(for config: InstanceConfiguration) -> WKWebViewConfiguration {
        if config.appStartPath == nil,
           let folder = Bundle.main.resourceURL?.appendingPathComponent("public"),
           config.appLocation.standardizedFileURL.path == folder.standardizedFileURL.path {
            entryDocument = folder.appendingPathComponent("index.html")
        }
        skipPluginProbes = !config.getPluginConfig("CapacitorCookies").getBoolean("enabled", false) &&
              !config.getPluginConfig("CapacitorHttp").getBoolean("enabled", false)
        return super.webViewConfiguration(for: config)
    }

    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        // Capacitor replaces the content controller after webViewConfiguration returns.
        // Install on the final controller, before Capacitor injects its bridge.
        if skipPluginProbes { installPluginFlags(on: configuration.userContentController) }
        startup?.observeMount(in: configuration.userContentController)
        if let entryDocument {
            let view = StudioWebView(frame: frame, configuration: configuration)
            view.initialDocument = entryDocument
            return view
        }
        return super.webView(with: frame, configuration: configuration)
    }

    private func installPluginFlags(on controller: WKUserContentController) {
        let startupConfig = #"""
        (() => {
          if (location.protocol !== 'capacitor:' || location.host !== 'localhost') return;
          const native = window.prompt;
          const checks = new Set(['{"type":"CapacitorCookies.isEnabled"}', '{"type":"CapacitorHttp"}']);
          function restore() {
            if (window.prompt === check) window.prompt = native;
          }
          function check(...args) {
            if (args.length !== 1 || !checks.delete(args[0])) return native.apply(window, args);
            if (!checks.size) restore();
            return 'false';
          }
          window.prompt = check;
          setTimeout(restore, 0);
        })();
        """#
        controller.addUserScript(WKUserScript(
            source: startupConfig, injectionTime: .atDocumentStart, forMainFrameOnly: true
        ))
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        let window = UIWindow(windowScene: windowScene)
        self.window = window
        let controller = StudioController()
        let startup = StudioStartup(frame: window.bounds)
        controller.startup = startup
        window.rootViewController = controller
        window.makeKeyAndVisible()
        window.addSubview(startup)
        startup.start(controller)

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// WebKit can take time to launch its content process. The first visible status and
/// recovery action must be available even before the first HTML document arrives.
private final class StudioStartup: UIView, WKScriptMessageHandler {
    private weak var controller: CAPBridgeViewController?
    private let retry = UIButton(type: .system)
    private var attempt = 0

    // Detect the actual React mount without polling WebKit during its coldest work.
    // The page's own scripts have no access to this isolated message handler.
    func observeMount(in content: WKUserContentController) {
        let studioReady = #"""
        (() => {
          if (location.protocol !== 'capacitor:' || location.host !== 'localhost') return;
          const check = () => {
            if (!document.querySelector('#root .app-container')) return;
            observer.disconnect();
            window.webkit?.messageHandlers?.avatarStudioReady?.postMessage('mounted');
          };
          const observer = new MutationObserver(check);
          observer.observe(document, { childList: true, subtree: true });
          check();
        })();
        """#
        content.add(self, contentWorld: .defaultClient, name: "avatarStudioReady")
        content.addUserScript(WKUserScript(
            source: studioReady, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: .defaultClient
        ))
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.webView === controller?.webView,
              let url = message.frameInfo.request.url, url.scheme == "capacitor", url.host == "localhost",
              message.body as? String == "mounted" else { return }
        finish()
    }

    private func finish() {
        attempt += 1
        controller?.webView?.configuration.userContentController
            .removeScriptMessageHandler(forName: "avatarStudioReady", contentWorld: .defaultClient)
        removeFromSuperview()
    }

    func start(_ controller: CAPBridgeViewController) {
        self.controller = controller
        autoresizingMask = [.flexibleWidth, .flexibleHeight]
        backgroundColor = UIColor(red: 4/255, green: 22/255, blue: 32/255, alpha: 1)
        let progress = UIActivityIndicatorView(style: .large)
        progress.color = .white
        progress.startAnimating()
        let title = UILabel()
        title.text = "Opening Companion Avatar…"
        title.font = .preferredFont(forTextStyle: .headline)
        title.adjustsFontForContentSizeCategory = true
        title.numberOfLines = 0
        title.textAlignment = .center
        title.textColor = .white
        retry.setTitle("Reload app", for: .normal)
        retry.setTitleColor(UIColor(red: 0.65, green: 0.93, blue: 0.86, alpha: 1), for: .normal)
        retry.addTarget(self, action: #selector(reload), for: .touchUpInside)
        let layout = UIStackView(arrangedSubviews: [progress, title, retry])
        layout.axis = .vertical
        layout.alignment = .center
        layout.spacing = 16
        layout.translatesAutoresizingMaskIntoConstraints = false
        addSubview(layout)
        NSLayoutConstraint.activate([
            layout.centerXAnchor.constraint(equalTo: centerXAnchor),
            layout.centerYAnchor.constraint(equalTo: centerYAnchor),
            layout.widthAnchor.constraint(lessThanOrEqualTo: safeAreaLayoutGuide.widthAnchor, constant: -32),
            retry.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)
        ])
        waitForStudio()
    }

    @objc private func reload() {
        controller?.loadWebView()
        waitForStudio()
    }

    private func waitForStudio() {
        attempt += 1
        let current = attempt
        retry.isHidden = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 10) { [weak self] in
            guard let self, self.attempt == current else { return }
            self.retry.isHidden = false
        }
        // Retain a recovery path if the mount notification is lost or script injection fails.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.25) { [weak self] in
            guard let self, self.attempt == current else { return }
            self.checkView(current)
        }
    }

    private func checkView(_ current: Int) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
            guard let self, self.window != nil, self.attempt == current else { return }
            // Observe only the mounted app root. A committed navigation can still be blank.
            guard let webView = self.controller?.webView, webView.url?.scheme == "capacitor" else {
                self.checkView(current)
                return
            }
            webView.evaluateJavaScript("!!document.querySelector('#root .app-container')") { [weak self] result, _ in
                guard let self, self.attempt == current else { return }
                if result as? Bool == true {
                    self.finish()
                } else {
                    self.checkView(current)
                }
            }
        }
    }
}
