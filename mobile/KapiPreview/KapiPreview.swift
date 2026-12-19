import SwiftUI
import WebKit

@main
struct KapiPreviewApp: App {
    var body: some Scene {
        WindowGroup {
            LessonPreview()
                .ignoresSafeArea()
                .preferredColorScheme(.light)
        }
    }
}

struct LessonPreview: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.allowsInlineMediaPlayback = true
        let web = WKWebView(frame: .zero, configuration: config)
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        guard let file = Bundle.main.url(forResource: "CongoLingo", withExtension: "html") else {
            web.loadHTMLString("<h1>Missing CongoLingo.html in Copy Bundle Resources</h1>", baseURL: nil)
            return web
        }
        web.loadFileURL(file, allowingReadAccessTo: file)
        return web
    }

    func updateUIView(_ view: WKWebView, context: Context) {}
}
