import ExpoModulesCore
import UIKit

public class AvenasAppearanceModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AvenasAppearance")

    // The app's appearance, "light", "dark" or "system" (Automatic), for the
    // next launch's splash (AvenasAppearanceAppDelegateSubscriber). What's on
    // screen now changes through React Native's Appearance.setColorScheme,
    // called beside this.
    AsyncFunction("saveTheme") { (theme: String) in
      SavedTheme.save(theme)
    }

    // The phone's own Dark Mode, for Automatic. React Native can't see it:
    // Info.plist pins the app's windows light (app.plugin.js), so their
    // traits say light whatever the phone does. On the main queue, where
    // UIKit's screens and scenes are read.
    AsyncFunction("phoneIsDark") { () -> Bool in
      MainActor.assumeIsolated { PhoneAppearance.isDark }
    }.runOnQueue(.main)
  }
}

/// The app's own appearance, where code running at launch can read it, before
/// any JavaScript has loaded.
enum SavedTheme {
  private static let key = "avenas.theme"

  /// "light", "dark" or "system" (Automatic); light when nothing's saved.
  static var theme: String {
    UserDefaults.standard.string(forKey: key) ?? "light"
  }

  static func save(_ theme: String) {
    UserDefaults.standard.set(theme, forKey: key)
  }
}

/// The phone's own light or dark. Not a window's (the app's are pinned light):
/// the screen's traits follow the phone.
@MainActor
enum PhoneAppearance {
  static var isDark: Bool {
    let scene = Utilities.keyWindow()?.windowScene
      ?? UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
    return scene?.screen.traitCollection.userInterfaceStyle == .dark
  }
}
