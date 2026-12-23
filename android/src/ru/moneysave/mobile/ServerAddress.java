package ru.moneysave.mobile;

/** Official domain migration without changing custom server connections. */
final class ServerAddress {
    static final String CURRENT = "https://master-money-save.com";
    private static final String PREVIOUS = "https://money-save-pro.ru";

    private ServerAddress() {}

    static String migrate(String origin) {
        return PREVIOUS.equals(origin) ? CURRENT : origin;
    }

    // Keep the existing account namespace for pending bank notifications.
    static String accountScope(String origin) {
        return CURRENT.equals(origin) ? PREVIOUS : origin;
    }
}
