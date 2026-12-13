package ru.moneysave.mobile;

import java.util.Locale;
import java.math.BigDecimal;
import java.util.regex.Pattern;
import java.util.regex.Matcher;

/** Только сумма в рублях, направление и известная метка. Произвольный текст не выходит из парсера. */
final class BankReceipt {
    final String bank, kind, merchant, hint;
    final long kopeks;

    private BankReceipt(String bank, String kind, long amount, String merchant, String hint) {
        this.bank = bank;
        this.kind = kind;
        this.kopeks = amount;
        this.merchant = merchant;
        this.hint = hint;
    }

    static String source(String pkg) {
        if (pkg == null) return null;
        switch (pkg) {
            case "ru.sberbankmobile": return "sber";
            case "com.idamob.tinkoff.android": return "tbank";
            case "ru.alfabank.mobile.android": return "alfa";
            case "ru.vtb24.mobilebanking.android": return "vtb";
            default: return null;
        }
    }

    private static final Pattern BLOCK = Pattern.compile(
        "код|парол|подтвер|pin\\b|пин(?![а-яё])|otp|3d.secure|вход(?!ящий перевод)|войти|никому|безопасн|заявк|запрос|"
        + "отклон|отказ|отмен|отменён|недостат|не прош|не выполн|ошиб|неуда|отменен|заблок|"
        + "можете|планир|будет|предсто|предлаг|подключ|кредитн.{0,12}лимит|скидк|напомина|оплатите|"
        + "подарим|получите|потратьте|выгод|рассрочк|одобр|доходност|розыгрыш|не соверш|не удало|"
        + "между (своими|вашими)|самому себе|себе|сво[ийюе] сч|собственн|на свой|со своего|"
        + "внутренн.{0,8}перевод|снятие налич|перевод между|\\$|€|\\busd\\b|\\beur\\b");
    private static final Pattern BALANCE = Pattern.compile("баланс|доступн|остаток|осталось|лимит|к[еэ]шб[еэ]к|бонус|комисси");
    private static final Pattern MONEY = Pattern.compile(
        "(?<![\\d.,])([+\\-−]?)\\s*(\\d{1,3}(?: \\d{3})+|\\d+)([.,]\\d{1,2})?\\s*(?:₽|р(?:уб(?:л(?:ей|я|ь))?)?(?![а-яёa-z0-9])|rub\\b)");
    private static final Pattern OUT = Pattern.compile("покупк[аиу]|оплат[аы]|оплачен|списа(?:ние|но|ли)|расход|перевод (?:с карты|отправлен|получателю|для)|исходящий перевод|вы перевели|плат[её]ж выполнен");
    private static final Pattern IN = Pattern.compile("зачислен|пополнен|поступлен|поступил|перевод (?:от |получен|вам)|входящий перевод|вам перевели|зарплат[аы]|внесение");
    private static final Pattern REFUND = Pattern.compile("возврат|возвращен|возвращён");
    private static final Pattern TRANSFER = Pattern.compile("перевод|перевели");
    private static final Pattern PURCHASE = Pattern.compile("покупк|оплат[аы]|оплачен");
    private static final String[][] LABELS = {
        {"Пятёрочка","food","пятёроч","пятероч","pyateroch","pyatyoroch","5ka.ru"},
        {"Магнит","food","магнит","magnit"},
        {"Перекрёсток","food","перекресток","перекрёсток","perekrestok"},
        {"ВкусВилл","food","вкусвилл","vkusvill"},
        {"Лента","food","lenta","лента "},
        {"Яндекс Лавка","food","яндекс лавка","yandex lavka","ya.lavka"},
        {"Яндекс Go","transport","yandex go","yandexgo","yandex taxi","яндекс go","яндекс такси","ya.taxi"},
        {"Метро","transport","московский метрополитен","mosmetro"},
        {"Аптека","health","аптека","apteka"},
        {"АЗС","fuel","азс ","лукойл","lukoil","газпромнефть"},
        {"Ozon","shopping","ozon"},
        {"Wildberries","shopping","wildberries"},
        {"Кафе","cafe","кофейня","кофе ","кафе ","coffee ","cafe "},
    };

    static BankReceipt parse(String pkg, String title, String text) {
        String bank = source(pkg);
        if (bank == null || title == null || text == null || title.length()+text.length() > 1200) return null;
        String value = (title + " " + text).toLowerCase(Locale.ROOT)
            .replaceAll("[\\p{Z}\\s]+"," ").trim();
        if (BLOCK.matcher(value).find()) return null;
        Matcher balance = BALANCE.matcher(value);
        if (balance.find()) value = value.substring(0,balance.start());
        value = value.replaceAll("[*•]{1,6}\\s*\\d{4}\\b"," ");
        if (value.matches(".*\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})? *(?:₽|р(?![а-яё])|руб|rub).*")) return null;
        Matcher money = MONEY.matcher(value);
        if (!money.find()) return null;
        String sign = money.group(1);
        String number = money.group(2).replace(" ","");
        if (number.length() > 12) return null;
        String fraction = money.group(3);
        long amount = new BigDecimal(number + (fraction == null ? "" : fraction.replace(',','.')))
            .movePointRight(2).longValueExact();
        if (amount <= 0 || money.find()) return null; // Несколько разных сумм требуют ручного ввода.
        boolean refund = REFUND.matcher(value).find();
        boolean income = refund || IN.matcher(value).find() || "+".equals(sign);
        boolean expense = (!refund && OUT.matcher(value).find()) || "-".equals(sign) || "−".equals(sign);
        if (income == expense) return null;
        if (refund) return new BankReceipt(bank,"income",amount,"Возврат","refund");
        if (TRANSFER.matcher(value).find() || (value.contains("сбп") && !PURCHASE.matcher(value).find()))
            return new BankReceipt(bank,income?"income":"expense",amount,"Перевод","transfer");
        if (income) return value.contains("зарплат")
            ? new BankReceipt(bank,"income",amount,"Зарплата","salary")
            : new BankReceipt(bank,"income",amount,"Поступление","");
        for (String[] row : LABELS) {
            for (int i = 2; i < row.length; i++) {
                if (value.contains(row[i])) return new BankReceipt(bank,"expense",amount,row[0],row[1]);
            }
        }
        return new BankReceipt(bank,"expense",amount,"Списание","");
    }
}
