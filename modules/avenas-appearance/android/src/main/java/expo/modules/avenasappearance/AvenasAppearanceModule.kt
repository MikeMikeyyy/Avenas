package expo.modules.avenasappearance

import android.app.UiModeManager
import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import android.os.Build
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AvenasAppearanceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AvenasAppearance")

    // The app's appearance ("light", "dark" or "system", Automatic) as this
    // app's own night mode (Android 12+). Android keeps it and draws the next
    // launch's splash in it, where it otherwise follows the phone. Before 12
    // there's no such setting, and the splash follows the phone.
    AsyncFunction("saveTheme") { theme: String ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@AsyncFunction
      val context = appContext.reactContext ?: return@AsyncFunction
      val uiModeManager = context.getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
        ?: return@AsyncFunction
      uiModeManager.setApplicationNightMode(
        when (theme) {
          "dark" -> UiModeManager.MODE_NIGHT_YES
          "system" -> UiModeManager.MODE_NIGHT_AUTO
          else -> UiModeManager.MODE_NIGHT_NO
        }
      )
    }.runOnQueue(Queues.MAIN)

    // The phone's own Dark Mode, for Automatic: the system's configuration,
    // which this app's own night mode (above) and React Native's
    // Appearance.setColorScheme don't change.
    AsyncFunction("phoneIsDark") {
      (Resources.getSystem().configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
        Configuration.UI_MODE_NIGHT_YES
    }
  }
}
