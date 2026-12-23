package ru.moneysave.mobile;

public final class ServerAddressTest {
    private static void equal(String expected, String actual) {
        if (!java.util.Objects.equals(expected, actual)) {
            throw new AssertionError("Expected " + expected + ", got " + actual);
        }
    }

    public static void main(String[] args) {
        String oldSite = "https://money-save-pro.ru";
        String newSite = "https://master-money-save.com";
        equal(newSite, ServerAddress.migrate(oldSite));
        equal(newSite, ServerAddress.migrate(newSite));
        equal(oldSite, ServerAddress.accountScope(newSite));
        equal(ServerAddress.accountScope(oldSite),
            ServerAddress.accountScope(ServerAddress.migrate(oldSite)));

        for (String custom : new String[]{
                "http://127.0.0.1:8082", "https://budget.example.com",
                "https://money-save-pro.ru.example.com", "https://money-save-pro.ru:8443",
                "https://master-money-save.com.example.com", "", null}) {
            equal(custom, ServerAddress.migrate(custom));
            equal(custom, ServerAddress.accountScope(custom));
        }
        System.out.println("Official domain migration and bank queue ownership verified.");
    }
}
