// AvenasEmojiKeyboardModule.swift
//
// The phone's own emoji keyboard, to pick one emoji: a held chat message's +
// (components/trainer/MessageHoldMenu.tsx), for any reaction past the six it
// offers. iOS has no emoji picker for an app to show, but its emoji keyboard
// is every emoji, with its search and the ones used most, so this puts an
// invisible text field on the window, has it ask for the emoji keyboard, and
// hands back the first emoji tapped into it. Nothing is ever typed into the
// field itself.
//
// pick() answers with that emoji, or nil once the keyboard goes without one
// (close(), a second pick(), the field losing focus).

import ExpoModulesCore
import UIKit

/// A text field that asks iOS for the emoji keyboard, whichever was used last.
final class EmojiOnlyField: UITextField {
  // A non-nil identifier is what has iOS honour textInputMode below.
  override var textInputContextIdentifier: String? { "" }

  override var textInputMode: UITextInputMode? {
    for mode in UITextInputMode.activeInputModes where mode.primaryLanguage == "emoji" {
      return mode
    }
    return super.textInputMode
  }
}

/// The field's delegate: the first emoji tapped, and the field letting go.
final class EmojiFieldDelegate: NSObject, UITextFieldDelegate {
  private let onPick: (String) -> Void
  private let onEnd: () -> Void

  init(onPick: @escaping (String) -> Void, onEnd: @escaping () -> Void) {
    self.onPick = onPick
    self.onEnd = onEnd
  }

  func textField(_ textField: UITextField, shouldChangeCharactersIn range: NSRange, replacementString string: String) -> Bool {
    if let first = string.first, EmojiFieldDelegate.isEmoji(first) {
      let emoji = String(first)
      // Not from inside the field's own edit: picking takes the field away.
      DispatchQueue.main.async { self.onPick(emoji) }
    }
    return false
  }

  func textFieldDidEndEditing(_ textField: UITextField) {
    onEnd()
  }

  /// Drawn as an emoji: what a reaction may be. A digit, # or * is an emoji
  /// character too, but alone it's text; with its keycap (1️⃣) it's taken.
  static func isEmoji(_ c: Character) -> Bool {
    guard let first = c.unicodeScalars.first else { return false }
    if first.properties.isEmojiPresentation { return true }
    return first.properties.isEmoji && c.unicodeScalars.count > 1
  }
}

public class AvenasEmojiKeyboardModule: Module {
  private var field: EmojiOnlyField?
  private var fieldDelegate: EmojiFieldDelegate?
  private var pending: Promise?

  public func definition() -> ModuleDefinition {
    Name("AvenasEmojiKeyboard")

    // Opens the emoji keyboard; answers with the emoji tapped, or nil.
    AsyncFunction("pick") { (promise: Promise) in
      self.open(promise)
    }.runOnQueue(.main)

    // Puts the keyboard away; a pick still waiting answers nil.
    AsyncFunction("close") {
      self.finish(nil)
    }.runOnQueue(.main)
  }

  private func open(_ promise: Promise) {
    // A pick still waiting gets nothing: one at a time.
    finish(nil)
    guard let window = keyWindow() else {
      promise.resolve(nil)
      return
    }
    let f = EmojiOnlyField(frame: CGRect(x: -100, y: -100, width: 1, height: 1))
    f.autocorrectionType = .no
    f.spellCheckingType = .no
    f.tintColor = .clear
    f.alpha = 0.02
    let delegate = EmojiFieldDelegate(
      onPick: { [weak self] emoji in self?.finish(emoji) },
      onEnd: { [weak self] in self?.finish(nil) }
    )
    f.delegate = delegate
    window.addSubview(f)
    field = f
    fieldDelegate = delegate
    pending = promise
    if !f.becomeFirstResponder() {
      finish(nil)
    }
  }

  /// Takes the field away and answers the pick waiting, once.
  private func finish(_ emoji: String?) {
    let promise = pending
    let f = field
    pending = nil
    field = nil
    fieldDelegate = nil
    // Its delegate first, so letting go doesn't come back here.
    f?.delegate = nil
    f?.resignFirstResponder()
    f?.removeFromSuperview()
    promise?.resolve(emoji)
  }

  private func keyWindow() -> UIWindow? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    for scene in scenes {
      for window in scene.windows where window.isKeyWindow {
        return window
      }
    }
    return scenes.first?.windows.first
  }
}
