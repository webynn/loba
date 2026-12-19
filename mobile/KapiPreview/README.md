# Kapi Preview

This is an isolated iPhone design prototype. It renders the included offline HTML in WKWebView. It does not use production login, APIs, analytics, notifications, cloud storage or shared app groups. The sample lesson progress resets on relaunch. The bilingual interface uses the CongoLingo website's illustrations, Dela Gothic One, Figtree and 12 audio clips.

## Run on an iPhone

1. Open KapiPreview.xcodeproj on a Mac with Xcode. Select the KapiPreview target and choose your team under Signing & Capabilities. Keep automatic signing enabled.
2. Keep the distinct bundle ID com.webynn.congolingo.kapipreview or use another unused preview identifier. Never use the store app's identifier.
3. Choose a connected iPhone running iOS 16 or newer and press Command-R. If prompted, follow Apple's device pairing and Developer Mode steps. The app is named Kapi Preview.

## Revert

Delete only Kapi Preview from the phone. The original CongoLingo app and its data remain separate. This folder can be discarded. No merge is required.

## Browser

Open CongoLingo.html in a browser with JavaScript enabled. All resources are embedded. The preview was tested in Chromium at iPhone widths. The Xcode build and signing require a Mac and have not been tested here.
