# MasterMoney for Android

[Download MasterMoney 0.7.0](https://github.com/kovev1983-gif/MasterMoney/releases/download/v0.7.0/MasterMoney.apk). Select **English** on the sign-in screen or in **Settings → App language**. On desktop, use **Profile → App language**. Your account keeps the preference across devices.

The app loads its interface from the configured server. It requires Android 8 or later and an up-to-date Android System WebView. Notification import requires both a compatible APK and the current web interface. [See the overview](../README.md#review-bank-notifications-on-android).

## Bank notifications

1. Check that your bank app sends push notifications for transactions.
2. In MasterMoney, open **Settings → Transactions → Banks → Open Android settings**. Android notification access covers all apps. Enable it on your own phone only if you accept that scope.
3. Return to MasterMoney, enable the banks you use and choose expenses, income or both for each bank. All banks are off by default. The main Android apps for SberBank, T-Bank, Alfa-Bank and VTB are supported. Other builds with different package identifiers may not be recognized.
4. On **Entry**, open **Transactions to review**. Check the notification date, amount, category and note. Confirm or skip each entry. Skip both sides of a transfer between your own accounts.

Only newly received, recognized transaction notifications in RUB are supported. Formats can change. If the bank hides the amount, sends only an SMS or does not display a notification, enter the transaction manually. MasterMoney does not retrieve account history or request bank passwords. It does not store the original push text. Once confirmed, a normal transaction with your chosen note is saved to your budget server.

Disabling a bank removes its pending suggestions. Signing out clears the queue and resets the bank selection. You can revoke notification access through **Manage access**. Transactions already saved to the budget remain available.

### Test in an isolated environment

From `app/`, run `node e2e/banks.mjs` with the test stack on port `5390` and password sign-in enabled. The test simulates the Android bridge with fictional amounts.

From `android/`, run `./tests/test-banks.ps1 -Serial emulator-5584`, replacing the serial with that of your test emulator. It checks the parser and queue in a separate test package without bank apps. Use the same JDK and SDK paths as the build script.

## First USB connection

Build the app or save [MasterMoney.apk](https://github.com/kovev1983-gif/MasterMoney/releases/download/v0.7.0/MasterMoney.apk) as `android/releases/MasterMoney-0.7.0.apk`. The connection script looks for ADB through `ADB`, `ANDROID_HOME`, `ANDROID_SDK_ROOT`, the standard Android Studio directory or PATH. For a custom SDK location, put its root path on one line in the local file `android/sdk.local`.

1. Open MasterMoney on your computer at `http://localhost:8082`.
2. Enable USB debugging in the phone's developer options. Connect a data cable and approve debugging for this computer.
3. From `android/`, run `node connect-usb.mjs`. The script installs the APK, connects it to the local server and opens the app. Confirm installation on the phone if prompted.
4. Select **Connect via USB** on first launch. Entries appear in the same budget as on the computer. Run the connection script again after reconnecting the cable.

## Connect to your website

On first launch, the app opens [master-money-save.com](https://master-money-save.com/). Sign in with your website account or select **Register**. Entries save to your budget on the server. To change the server address, open **Connection** in the app header or long-press the app icon.

Version 0.7.0 switches existing connections from the previous official domain to master-money-save.com. Custom servers and USB connections keep their addresses. Sign in with your existing account on the new domain; it uses the same ledger. The official domain change retains the account namespace used for pending bank notifications.

You can also transfer the APK to your phone and open it in the Files app. If Android requests installation permission for that source, allow it for the app you use to open the APK.

## Build and update

At launch and every 30 minutes, the app checks `/downloads/android.json` on master-money-save.com. When a newer version is available, select **Update app** and confirm installation in Android. Older APKs can still download the update from the previous domain. Version 0.1.0 opens the download link in the phone's browser.

Use PowerShell 7 to run `./build.ps1` with `JAVA_HOME` pointing to JDK 21 and `ANDROID_HOME` pointing to Android SDK Platform 36 with Build Tools 36.0.0. For custom paths, pass `-Jdk`, `-AndroidJar` and `-BuildTools`.

The package identifier is `ru.moneysave.mobile`. Versions are set in `AndroidManifest.xml`. Increase `versionCode` for each release and retain the signing key. On the first build, the script creates the key in `%LOCALAPPDATA%\Money-Save\AndroidSigning`. Its password is protected with Windows DPAPI for the current user. The same key is required to install updates over an existing APK.

On the update server, first publish `MasterMoney-<version>.apk` under `/downloads/`. For older app versions, keep a second link to the same APK named `Money-Save-<version>.apk`. Then replace `android.json` with the file from that build using an atomic rename. The update button downloads the APK version specified in that file.
