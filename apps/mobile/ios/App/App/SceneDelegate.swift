import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        let controller = CAPBridgeViewController()
        window?.rootViewController = controller
        window?.makeKeyAndVisible()
        if let window {
            let startup = StudioStartup(frame: window.bounds)
            window.addSubview(startup)
            startup.start(controller)
        }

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
private final class StudioStartup: UIView {
    private weak var controller: CAPBridgeViewController?
    private let retry = UIButton(type: .system)
    private var attempt = 0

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
        checkView(current)
    }

    private func checkView(_ current: Int) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
            guard let self, self.window != nil, self.attempt == current else { return }
            // Observe only the mounted app root. A committed navigation can still be blank.
            self.controller?.webView?.evaluateJavaScript("!!document.querySelector('#root .app-container')") { [weak self] result, _ in
                guard let self, self.attempt == current else { return }
                if result as? Bool == true {
                    self.removeFromSuperview()
                } else {
                    self.checkView(current)
                }
            }
        }
    }
}
