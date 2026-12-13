package ru.moneysave.mobile;

/** Синтетические уведомления. Запускается обычным JDK вместе с BankReceipt.java. */
public final class BankReceiptTest {
    private static final String SBER="ru.sberbankmobile";
    private static final String T="com.idamob.tinkoff.android";
    private static final String ALFA="ru.alfabank.mobile.android";
    private static final String VTB="ru.vtb24.mobilebanking.android";
    private static int checks;
    private static void check(boolean ok,String reason) {
        if (!ok) throw new AssertionError(reason);
        checks++;
    }
    private static void sample(String pkg,String bank,String title,String text,String kind,long amount,String label,String hint) {
        BankReceipt r=BankReceipt.parse(pkg,title,text);
        check(r!=null && r.bank.equals(bank) && r.kind.equals(kind) && r.kopeks==amount &&
            label.equals(r.merchant) && hint.equals(r.hint),bank+" "+label+" "+amount);
    }
    public static void main(String[] args) {
        sample(SBER,"sber","СберБанк","Покупка 1 247,50 ₽ Пятёрочка. Баланс 500 ₽","expense",124750,"Пятёрочка","food");
        sample(T,"tbank","Покупка","1\u202f250.50 RUB. YA.TAXI. Доступно 800 ₽","expense",125050,"Яндекс Go","transport");
        sample(ALFA,"alfa","Оплата 890 р.","Магнит *1234","expense",89000,"Магнит","food");
        sample(VTB,"vtb","ВТБ","Зачисление 70 000 руб. Зарплата","income",7000000,"Зарплата","salary");
        sample(SBER,"sber","Оплата","•• 4321 123 ₽ в неизвестном магазине","expense",12300,"Списание","");
        sample(T,"tbank","Возврат покупки","+250,5₽ Ozon","income",25050,"Возврат","refund");
        sample(ALFA,"alfa","Перевод от отправителя","1 000 ₽ по СБП","income",100000,"Перевод","transfer");
        sample(VTB,"vtb","Входящий перевод СБП","300 ₽","income",30000,"Перевод","transfer");
        sample(ALFA,"alfa","Исходящий перевод","400 руб.","expense",40000,"Перевод","transfer");
        sample(SBER,"sber","Оплата по СБП","250 ₽ Пятерочка","expense",25000,"Пятёрочка","food");
        sample(VTB,"vtb","ВТБ","−99,99 ₽ Wildberries","expense",9999,"Wildberries","shopping");
        sample(SBER,"sber","Поступление","500 рублей от Иванова. Баланс: 1 000 ₽","income",50000,"Поступление","");
        sample(SBER,"sber","Покупка","0,01 руб. в Аптеке","expense",1,"Списание","");
        check(BankReceipt.parse(SBER+".example","Покупка","300 ₽")==null,"unknown app");
        check(BankReceipt.parse(null,"Покупка","300 ₽")==null,"null package");
        for (String text:new String[]{
            "Код для оплаты 250 ₽", "Никому не сообщайте, покупка 250 ₽", "Вход в приложение +500 ₽",
            "Оплата 300 ₽ отклонена", "Отказ при оплате 500 ₽", "Покупка не прошла 500 ₽",
            "Недостаточно средств. Оплата 100 ₽", "Перевод между своими счетами +10 000 ₽",
            "СБП себе −12 ₽", "Снятие наличных −500 ₽", "Ваш баланс +500 ₽", "Списание. Доступно 400 ₽",
            "Покупка 15 ₽ и 20 ₽", "Покупка 15 USD", "Оплата 200 ₽ ($2)", "Покупка 1,234.50 ₽",
            "Покупка 300", "Покупка 0 рублей", "Покупка 10,123 ₽", "Получите +100 ₽ за покупку",
            "Покупка 1000000000000 ₽", "Покупка +500 ₽", "Поступление −500 ₽", "500 ₽", "Кэшбэк +50 ₽"
        }) check(BankReceipt.parse(SBER,"СберБанк",text)==null,"ignored: "+text);
        System.out.println(checks+" synthetic notification checks OK");
    }
}
