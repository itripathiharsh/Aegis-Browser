# Nivrok Browser — R8 release rules
# Enable full optimization + obfuscation for smallest APK
-optimizationpasses 5
-allowaccessmodification
-repackageclasses ''

# Preserve line numbers for clean crash reports
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Keep the Activity entry point declared in AndroidManifest
-keep class com.nivrok.browser.ui.MainActivity { <init>(...); }

# Keep @JavascriptInterface methods on NativeBridge (called from JS)
-keepclassmembers class com.nivrok.browser.bridge.NativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep BroadcastReceiver declared in manifest
-keep class com.nivrok.browser.updater.PackageReplacedReceiver { <init>(...); }

# Strip Android logging in release
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
    public static int i(...);
}
