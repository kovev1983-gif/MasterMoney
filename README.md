<h1 align="center">
  <a href="https://money-save-pro.ru/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/brand/master-money-dark.svg">
      <img src="app/client/public/app-icons/master-money.svg" width="378" alt="MasterMoney">
    </picture>
  </a>
</h1>

<p align="center">
  <strong>Record a purchase, check your balance and see where the month is heading.</strong>
</p>

<p align="center">
  <a href="https://github.com/kovev1983-gif/MasterMoney/releases/latest"><img alt="Latest GitHub release" src="https://img.shields.io/github/v/release/kovev1983-gif/MasterMoney?style=flat-square&amp;logo=github&amp;label=release&amp;color=3349ce"></a>
  <a href="#github-activity"><img alt="GitHub repository views in the last 14 days, with the snapshot date" src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fkovev1983-gif%2FMasterMoney%2Fcodex%2Ftraffic%2Fviews.json&amp;style=flat-square&amp;cacheSeconds=3600"></a>
  <a href="https://github.com/kovev1983-gif/MasterMoney/releases"><img alt="Total MasterMoney APK downloads on GitHub" src="https://img.shields.io/github/downloads/kovev1983-gif/MasterMoney/MasterMoney.apk?style=flat-square&amp;logo=android&amp;logoColor=white&amp;label=APK%20downloads&amp;color=087762&amp;displayAssetName=false"></a>
  <a href="#get-started"><img alt="Available in English and Russian" src="https://img.shields.io/badge/languages-EN%20%7C%20RU-225D9B?style=flat-square"></a>
  <a href="https://yoomoney.ru/fundraise/1M4QD2RR724.261213"><img alt="Donate to MasterMoney via YooMoney in RUB" src="https://img.shields.io/badge/Donate-YooMoney%20%7C%20RUB-7136D5?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://money-save-pro.ru/"><strong>Open the website</strong></a> ·
  <a href="https://money-save-pro.ru/mobile/"><strong>Mobile web</strong></a> ·
  <a href="https://github.com/kovev1983-gif/MasterMoney/releases/download/v0.6.0/MasterMoney-demo.html"><strong>Try the offline dashboard</strong></a> ·
  <a href="https://github.com/kovev1983-gif/MasterMoney/releases/latest/download/MasterMoney.apk"><strong>Download for Android</strong></a>
</p>

**You have ₽69,810. Why can you only spend ₽43,110 more this month?** In the December 13 example, you started with ₽43,600, earned ₽51,100 and spent ₽24,890. The full balance carries over from November. Your December spending limit is ₽68,000, so you have **₽43,110 left in the plan**.

MasterMoney keeps both figures in view. Tap a category to see what changed, or check the forecast to decide whether to slow down before the month ends.

<p align="center">
  <a href="docs/images/dashboard.png"><img src="docs/images/dashboard.png" width="31%" alt="Dashboard with a running balance of 69,810 rubles"></a>
  <a href="docs/images/entry.png"><img src="docs/images/entry.png" width="31%" alt="Expense entry with a date, category and person"></a>
  <a href="docs/images/pace.png"><img src="docs/images/pace.png" width="31%" alt="Spending pace and the month-end forecast"></a>
</p>

## Get started

- **Explore the example.** [Download the interactive dashboard](https://github.com/kovev1983-gif/MasterMoney/releases/download/v0.6.0/MasterMoney-demo.html) and open the HTML file in a browser. Choose **Темп расходов** (spending pace) or **Лимиты** (limits). The example runs offline with fictional data. It needs no login or bank access.
- **Use a browser.** Open [the website](https://money-save-pro.ru/) or [the mobile interface](https://money-save-pro.ru/mobile/). You can add the mobile page to your home screen.
- **Use Android.** Download [MasterMoney.apk](https://github.com/kovev1983-gif/MasterMoney/releases/latest/download/MasterMoney.apk) for Android 8 or later. The app loads the web interface from the configured server. Use the same account on the phone and in the browser to share your ledger.

> **[MasterMoney 0.6.0](https://github.com/kovev1983-gif/MasterMoney/releases/tag/v0.6.0)** brings English and Russian to the browser and Android. Choose your language at sign-in or change it in your profile. Existing Android users can install the signed update over the previous version.

Choose **English** or **Русский** in **Profile → App language** on desktop or **Settings → App language** on mobile. The choice follows your account. Both languages use Russian rubles (RUB). The 20 screenshots show a fictional account in Russian. Switch languages in the offline example with the button next to the logo. Select any image to enlarge it.

## Record a purchase or income

1. Open **Запись** (entry). Choose **Расход** (expense) or **Доход** (income) and enter an amount.
2. Pick a category. For a purchase, you can add a note and choose who it was for. Swipe through recent dates or open the calendar to enter an older receipt.
3. Save the entry. To correct a mistake, open **Реестр** (register), choose the transaction and use the pencil button.

For example, the sample household has spent ₽9,140 of its ₽26,000 grocery budget. Another ₽1,250 at the store would leave **₽15,610** for groceries.

<p align="center">
  <a href="docs/images/income.png"><img src="docs/images/income.png" width="31%" alt="Income entry with a separate set of categories"></a>
  <a href="docs/images/ledger.png"><img src="docs/images/ledger.png" width="31%" alt="Transaction register with editable entries"></a>
  <a href="docs/images/edit.png"><img src="docs/images/edit.png" width="31%" alt="Editing an existing transaction"></a>
</p>

## Read the forecast

The household is on track to spend about **₽59,353** by December 31. That fits the overall budget, but two categories need attention. The forecast extends the average daily spending so far across the entire period.

| Category | Spent in 13 days | December limit | Projected by December 31 |
| --- | ---: | ---: | ---: |
| Groceries | ₽9,140 | ₽26,000 | ₽21,795 |
| Transport | ₽3,850 | ₽6,500 | ₽9,181 |
| Leisure | ₽4,460 | ₽8,000 | ₽10,635 |

The filled bar shows actual spending. Separate markers show the budget and the projected total. **Green** means the forecast fits the limit, **yellow** flags a likely overrun and **red** means spending has already exceeded the limit.

<p align="center">
  <a href="docs/images/limits.png"><img src="docs/images/limits.png" width="31%" alt="Category limits and projected overruns"></a>
  <a href="docs/images/forecast.png"><img src="docs/images/forecast.png" width="31%" alt="Category spending with separate budget and forecast markers"></a>
  <a href="docs/images/budget.png"><img src="docs/images/budget.png" width="31%" alt="Budget settings for a spending limit or an income goal"></a>
</p>

In **Бюджет** (budget), set an overall limit or choose a category. Set the start date, use a week, month, quarter or year, or pick dates on the calendar. Income goals use the same period controls. Proportional planning spreads a limit over the days in the period. The forecast is available either way.

## Compare periods

Use the first button in **Дашборд** (dashboard) to change the period. Swipe to a previous or upcoming period. Look at the daily calendar to find a spending spike and open the register to check the individual entries.

<p align="center">
  <a href="docs/images/days.png"><img src="docs/images/days.png" width="38%" alt="Daily spending in the calendar"></a>
  <a href="docs/images/months.png"><img src="docs/images/months.png" width="38%" alt="Period selection with months and years"></a>
</p>

On a larger screen, the report shows the period totals and category breakdown together.

<p align="center">
  <a href="docs/images/report.png"><img src="docs/images/report.png" width="100%" alt="Desktop report with summary figures and category breakdowns"></a>
</p>

## Review bank notifications on Android

The Android app can suggest entries from new ruble transaction notifications from **SberBank, T-Bank, Alfa-Bank and VTB**. All four are off by default. Android grants broad notification access. Read the [Android setup and privacy notes](android/README.md) before enabling it.

1. Open **Настройки → Операции → Банки** (settings → transactions → banks). Grant notification access in Android and choose which banks and transaction types to include.
2. Open **Операции на проверку** (pending transactions) in the entry screen. Check the amount, date and category. Skip transfers between your own accounts.
3. Confirm the entry to save it to your budget. Pending suggestions stay in an encrypted queue on the phone.

<p align="center">
  <a href="docs/images/banks.png"><img src="docs/images/banks.png" width="31%" alt="Android notification settings for four banks"></a>
  <a href="docs/images/inbox.png"><img src="docs/images/inbox.png" width="31%" alt="Pending transactions awaiting a decision on the phone"></a>
  <a href="docs/images/review.png"><img src="docs/images/review.png" width="31%" alt="Review of a suggested expense before saving"></a>
</p>

This feature does not request bank credentials, read SMS messages or download account history. A hidden amount or a changed notification format can prevent recognition. The separate Sber API trial uses a simulated server and cannot connect to a personal card.

## Make it yours

Choose category icons, show icons alone in the entry screen, rearrange your navigation shortcuts and pick a background color, pattern or photo.

<p align="center">
  <a href="docs/images/categories.png"><img src="docs/images/categories.png" width="31%" alt="Managing categories and their icons"></a>
  <a href="docs/images/tabs.png"><img src="docs/images/tabs.png" width="31%" alt="Choosing shortcuts for the bottom navigation bar"></a>
  <a href="docs/images/wallpaper.png"><img src="docs/images/wallpaper.png" width="31%" alt="Background color and pattern options"></a>
</p>

Add household members and photos in **Настройки** (settings). **Спросить** (ask) is an optional budget chat. When enabled, the server sends your question and relevant financial context to DeepSeek. Avoid including sensitive details in notes or questions. The conversation below is a test example.

<p align="center">
  <a href="docs/images/settings.png"><img src="docs/images/settings.png" width="38%" alt="Settings grouped by task"></a>
  <a href="docs/images/assistant.png"><img src="docs/images/assistant.png" width="38%" alt="Illustrative answer in the budget chat"></a>
</p>

## Support MasterMoney

[Donate via YooMoney](https://yoomoney.ru/fundraise/1M4QD2RR724.261213) to support development of the budget planner, reports and Android app. The donation form is in Russian and accepts contributions in Russian rubles (RUB).

## GitHub activity

The **repo views** badge shows [GitHub’s 14-day page view total](https://docs.github.com/en/rest/metrics/traffic#get-page-views) for this repository and the date of the snapshot. The count can decrease as older days leave the window. The daily refresh runs on the maintainer’s computer when available. Only the [aggregate count and date](https://github.com/kovev1983-gif/MasterMoney/blob/codex/traffic/views.json) are published. Maintainers can see the breakdown in [Insights → Traffic](https://github.com/kovev1983-gif/MasterMoney/graphs/traffic).

**APK downloads** counts downloads of `MasterMoney.apk` across [GitHub releases](https://github.com/kovev1983-gif/MasterMoney/releases). Direct downloads from money-save-pro.ru, source archives and in-app updates are separate. A download does not confirm an installation.

## Run locally

Use Git, Node.js 24, npm and Docker with Compose v2. Run the following commands from a terminal.

```sh
git clone https://github.com/kovev1983-gif/MasterMoney.git
cd MasterMoney/app
npm ci
cp .env.example .env
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Put the generated value in `JWT_SECRET` in your local `.env`. Keep `PASSWORD_LOGIN=on`. Use a dedicated local PostgreSQL password and set it in both `POSTGRES_PASSWORD` and `DATABASE_URL`. Keep credentials out of Git. The optional `DEEPSEEK_API_KEY` belongs on the server only.

```sh
npm run db:up
npm run build:shared
npm run migrate
npm run dev
```

Wait for PostgreSQL to be ready before running migrations. Open [the local app](http://127.0.0.1:5300/) and create a local account. Vite proxies API requests to [the server](http://127.0.0.1:3200/api/health). PostgreSQL 16 uses local port `5436` by default.

### Tests and demo

In `app/`, run the unit tests, type checks and production build. The last two commands exercise the simulated bank API and build the offline sample in `outputs/MasterMoney-demo.html`.

```sh
npm test
npm run typecheck
npm run build
npm run sber:trial
npm run demo
```

With the local database running, start the isolated test stack in one terminal.

```sh
npm run stack:test -- --password-login=on
```

It uses `moneysave_test`, API port `3290` and web port `5390`. Use a second terminal in `app/` with Chrome installed to exercise the interface and regenerate the gallery.

```sh
npm run e2e
npm run e2e:api
npm run e2e:language
npm run readme:images
```

### Source code

| Directory | Contents |
| --- | --- |
| [app/client](app/client) | React web and mobile interfaces |
| [app/server](app/server) | API, authentication, PostgreSQL migrations and optional AI chat |
| [app/packages/shared](app/packages/shared) | Shared types, periods and budget calculations |
| [android](android) | Android WebView app, notification review and [build instructions](android/README.md) |
| [app/e2e](app/e2e) | Browser tests, API scenarios and synthetic dashboard data |
