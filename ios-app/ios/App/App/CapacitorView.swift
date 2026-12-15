import SwiftUI
import UIKit
import Capacitor
import AuthenticationServices
import StoreKit
import Photos
import SafariServices

// طلّة Talla — the native side of the photographer app.
// The studio screens are bundled inside the app (nothing is loaded from a website). This file adds what
// only the phone can do: Sign in with Apple, the system Google sign-in sheet, App Store subscriptions,
// the iOS share sheet, saving the QR poster to Photos, haptics and in-app Safari for links.

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        TallaBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class TallaBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(TallaNativePlugin())
        let navy = UIColor(red: 13 / 255, green: 16 / 255, blue: 34 / 255, alpha: 1)
        webView?.isOpaque = false
        webView?.backgroundColor = navy
        webView?.scrollView.backgroundColor = navy
        webView?.allowsLinkPreview = false
    }
}

@objc(TallaNativePlugin)
public class TallaNativePlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding,
    ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "TallaNativePlugin"
    public let jsName = "TallaNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "info", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "auth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appleSignIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appleState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "entitlements", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveImage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openUrl", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "haptic", returnType: CAPPluginReturnPromise),
    ]

    private var authSession: ASWebAuthenticationSession?
    private var appleCall: CAPPluginCall?
    private var updates: Task<Void, Never>?

    override public func load() {
        // Renewals, refunds and purchases made on another device arrive here.
        updates = Task.detached { [weak self] in
            for await result in StoreKit.Transaction.updates {
                if case .verified(let t) = result { await t.finish() }
                self?.notifyListeners("subscription", data: [:])
            }
        }
    }

    deinit { updates?.cancel() }

    private func anchor() -> ASPresentationAnchor {
        if let w = bridge?.viewController?.view.window { return w }
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.first?.windows.first ?? ASPresentationAnchor()
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { anchor() }
    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor { anchor() }

    // MARK: app info (and the screenshot mode used by the build machine)
    @objc func info(_ call: CAPPluginCall) {
        let b = Bundle.main
        call.resolve([
            "version": b.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "",
            "build": b.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "",
            "shot": UserDefaults.standard.string(forKey: "tallaShot") ?? "",
            "shotLang": UserDefaults.standard.string(forKey: "tallaShotLang") ?? "",
        ])
    }

    // MARK: Google sign-in in the system sheet (Google does not allow sign-in inside an app's web view)
    @objc func auth(_ call: CAPPluginCall) {
        guard let s = call.getString("url"), let url = URL(string: s) else { return call.reject("bad_url", "bad_url") }
        let scheme = call.getString("scheme") ?? "talla"
        let ephemeral = call.getBool("ephemeral") ?? false
        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] cb, err in
                self?.authSession = nil
                if let cb = cb { call.resolve(["url": cb.absoluteString]); return }
                if let e = err as? ASWebAuthenticationSessionError, e.code == .canceledLogin {
                    call.reject("cancelled", "cancelled"); return
                }
                call.reject(err?.localizedDescription ?? "auth_failed", "failed")
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = ephemeral
            self.authSession = session
            if !session.start() { call.reject("could_not_start", "failed") }
        }
    }

    // MARK: Sign in with Apple
    @objc func appleSignIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.appleCall = call
            let req = ASAuthorizationAppleIDProvider().createRequest()
            req.requestedScopes = [.fullName, .email]
            let c = ASAuthorizationController(authorizationRequests: [req])
            c.delegate = self
            c.presentationContextProvider = self
            c.performRequests()
        }
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = appleCall else { return }
        appleCall = nil
        guard let cred = authorization.credential as? ASAuthorizationAppleIDCredential else {
            call.reject("no_credential", "failed"); return
        }
        call.resolve([
            "user": cred.user,
            "email": cred.email ?? "",
            "givenName": cred.fullName?.givenName ?? "",
            "familyName": cred.fullName?.familyName ?? "",
        ])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let call = appleCall else { return }
        appleCall = nil
        if let e = error as? ASAuthorizationError, e.code == .canceled { call.reject("cancelled", "cancelled"); return }
        call.reject(error.localizedDescription, "failed")
    }

    @objc func appleState(_ call: CAPPluginCall) {
        let user = call.getString("user") ?? ""
        if user.isEmpty { call.resolve(["state": "notFound"]); return }
        ASAuthorizationAppleIDProvider().getCredentialState(forUserID: user) { st, _ in
            var s = "other"
            switch st {
            case .authorized: s = "authorized"
            case .revoked: s = "revoked"
            case .notFound: s = "notFound"
            default: s = "other"
            }
            call.resolve(["state": s])
        }
    }

    // MARK: App Store subscriptions (StoreKit 2)
    private func unitName(_ u: Product.SubscriptionPeriod.Unit) -> String {
        switch u {
        case .day: return "day"
        case .week: return "week"
        case .month: return "month"
        case .year: return "year"
        @unknown default: return "other"
        }
    }

    @objc func products(_ call: CAPPluginCall) {
        let ids = (call.getArray("ids") ?? []).compactMap { $0 as? String }
        Task {
            do {
                let found = try await Product.products(for: ids)
                var out: [[String: Any]] = []
                for p in found {
                    var o: [String: Any] = [
                        "id": p.id,
                        "title": p.displayName,
                        "price": p.displayPrice,
                        "amount": NSDecimalNumber(decimal: p.price).doubleValue,
                    ]
                    if let sub = p.subscription {
                        o["unit"] = self.unitName(sub.subscriptionPeriod.unit)
                        o["count"] = sub.subscriptionPeriod.value
                        if let intro = sub.introductoryOffer {
                            o["introUnit"] = self.unitName(intro.period.unit)
                            o["introCount"] = intro.period.value
                            o["introFree"] = intro.paymentMode == .freeTrial
                        }
                        o["eligible"] = await sub.isEligibleForIntroOffer
                    }
                    out.append(o)
                }
                call.resolve(["products": out])
            } catch {
                call.reject(error.localizedDescription, "store")
            }
        }
    }

    private func status() async -> [String: Any] {
        var best: StoreKit.Transaction? = nil
        for await r in StoreKit.Transaction.currentEntitlements {
            guard case .verified(let t) = r, t.productType == .autoRenewable, t.revocationDate == nil else { continue }
            if let b = best, (b.expirationDate ?? .distantPast) >= (t.expirationDate ?? .distantPast) { continue }
            best = t
        }
        guard let t = best else { return ["active": false] }
        var o: [String: Any] = ["active": true, "productId": t.productID]
        if let e = t.expirationDate { o["expires"] = e.timeIntervalSince1970 * 1000 }
        o["trial"] = t.offerType == StoreKit.Transaction.OfferType.introductory
        return o
    }

    @objc func entitlements(_ call: CAPPluginCall) {
        Task { call.resolve(await self.status()) }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("bad_id", "bad_id") }
        Task {
            do {
                guard let p = try await Product.products(for: [id]).first else { call.reject("not_found", "not_found"); return }
                let result = try await p.purchase()
                switch result {
                case .success(let v):
                    switch v {
                    case .verified(let t):
                        await t.finish()
                        var o = await self.status()
                        o["status"] = "ok"
                        call.resolve(o)
                    case .unverified:
                        call.reject("unverified", "unverified")
                    }
                case .pending:
                    call.resolve(["status": "pending"])
                case .userCancelled:
                    call.resolve(["status": "cancelled"])
                @unknown default:
                    call.resolve(["status": "unknown"])
                }
            } catch {
                call.reject(error.localizedDescription, "store")
            }
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        Task {
            do { try await AppStore.sync() } catch { /* the person may cancel the App Store sign-in; report what we have */ }
            call.resolve(await self.status())
        }
    }

    @objc func manage(_ call: CAPPluginCall) {
        Task { @MainActor in
            let fallback = URL(string: "https://apps.apple.com/account/subscriptions")!
            if let scene = self.bridge?.viewController?.view.window?.windowScene {
                do { try await AppStore.showManageSubscriptions(in: scene) } catch { await UIApplication.shared.open(fallback) }
            } else {
                await UIApplication.shared.open(fallback)
            }
            call.resolve()
        }
    }

    // MARK: share sheet, Photos, Safari, haptics
    @objc func share(_ call: CAPPluginCall) {
        var items: [Any] = []
        if let t = call.getString("text"), !t.isEmpty { items.append(t) }
        if let u = call.getString("url"), let url = URL(string: u) { items.append(url) }
        for f in (call.getArray("files") ?? []).compactMap({ $0 as? JSObject }) {
            guard let b64 = f["data"] as? String, let data = Data(base64Encoded: b64) else { continue }
            let name = ((f["name"] as? String) ?? "talla.png").replacingOccurrences(of: "/", with: "-")
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
            do { try data.write(to: url, options: .atomic); items.append(url) } catch { continue }
        }
        if items.isEmpty { return call.reject("nothing_to_share", "bad_input") }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("no_view", "failed"); return }
            let a = UIActivityViewController(activityItems: items, applicationActivities: nil)
            if let pop = a.popoverPresentationController {
                pop.sourceView = vc.view
                pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 80, width: 1, height: 1)
            }
            a.completionWithItemsHandler = { _, done, _, _ in call.resolve(["done": done]) }
            vc.present(a, animated: true)
        }
    }

    @objc func saveImage(_ call: CAPPluginCall) {
        guard let b64 = call.getString("data"), let data = Data(base64Encoded: b64) else { return call.reject("bad_data", "bad_input") }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { st in
            guard st == .authorized || st == .limited else { call.reject("denied", "denied"); return }
            PHPhotoLibrary.shared().performChanges({
                let req = PHAssetCreationRequest.forAsset()
                req.addResource(with: .photo, data: data, options: nil)
            }) { ok, err in
                if ok { call.resolve() } else { call.reject(err?.localizedDescription ?? "save_failed", "failed") }
            }
        }
    }

    @objc func openUrl(_ call: CAPPluginCall) {
        guard let s = call.getString("url"), let url = URL(string: s), let scheme = url.scheme?.lowercased() else {
            return call.reject("bad_url", "bad_url")
        }
        DispatchQueue.main.async {
            if scheme == "https" || scheme == "http" {
                guard let vc = self.bridge?.viewController else { call.reject("no_view", "failed"); return }
                let sf = SFSafariViewController(url: url)
                sf.preferredControlTintColor = UIColor(red: 212 / 255, green: 175 / 255, blue: 55 / 255, alpha: 1)
                sf.preferredBarTintColor = UIColor(red: 13 / 255, green: 16 / 255, blue: 34 / 255, alpha: 1)
                vc.present(sf, animated: true)
                call.resolve()
            } else if ["tel", "mailto", "sms"].contains(scheme) {
                UIApplication.shared.open(url)
                call.resolve()
            } else {
                call.reject("bad_url", "bad_url")
            }
        }
    }

    @objc func haptic(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? "light"
        DispatchQueue.main.async {
            switch kind {
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "warning": UINotificationFeedbackGenerator().notificationOccurred(.warning)
            case "error": UINotificationFeedbackGenerator().notificationOccurred(.error)
            case "medium": UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            default: UIImpactFeedbackGenerator(style: .light).impactOccurred()
            }
            call.resolve()
        }
    }
}
