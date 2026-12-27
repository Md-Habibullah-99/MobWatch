# MobWatch

A live map of mob attacks, riots, violent crime, terror and armed conflict, built automatically from world news. It has a web app, a server and an Android app.

**No API key is needed.** News comes from the free [GDELT Project](https://www.gdeltproject.org/), which scans news sites worldwide every 15 minutes. The map is OpenStreetMap.

## Run the web app

You need [Node.js](https://nodejs.org) 22.13 or newer.

```bash
npm install
npm start
```

Open http://localhost:8080. The first start downloads the last 24 hours of news (roughly 1 GB) and shows the newest first. After that it checks every 5 minutes and downloads about 1 GB a day. Set `GDELT_TRANSLATED=false` to use only English news and far less data.

Settings are explained in `.env.example`. Copy it to `.env` to change them.

## Use the Android app

Install `MobWatch.apk` (Android 8 or newer). **It works on its own, without the server.** The phone downloads GDELT's small event files (about 6 MB a day), sorts them and saves up to 30 days of incidents.

You can still connect a server. It finds more than twice as many incidents, because it reads the full news files, including real headlines. The phone only has the words in each article's link. Tap **Settings** and enter the server's address:

- Same Wi-Fi: your computer's address, such as `http://192.168.0.10:8080`.
- Anywhere: the address of the server once it is online (see below).

Clear the address to go back to loading news on the phone.

In the same dialog you can turn on alerts for new incidents, by group, country and number killed. They work with or without a server. Android checks about every 15 minutes, less often when the phone saves battery.

To build it yourself, install the Android SDK (or Android Studio), then:

```bash
cd android && ./gradlew assembleRelease
```

The code that runs on the phone is in `mobile/`. After changing it, or `classify.js`, `geo.js`, `victims.js` or `merge.js` in `server/`, run `npm install && npm run build:mobile` before building the APK.

The APK lands in `android/app/build/outputs/apk/release/`. It is signed with your machine's debug key. That is fine for installing it yourself, but an APK built on another machine will not install over it, so uninstall the old one first. Use your own signing key for Google Play.

## Put it online

Any host that runs Docker works:

```bash
docker build -t mobwatch .
docker run -d -p 8080:8080 -v mobwatch:/data mobwatch
```

Give it at least 1 GB of memory and a permanent disk at `/data`. Put it behind HTTPS if the public will use it.

## How it works

1. `server/gdelt.js` downloads new GDELT files. `server/feeds.js` reads optional RSS feeds and NewsAPI.
2. `server/classify.js` keeps headlines about a new violent incident and sorts them into nine types. It drops accidents, sport, films, court cases and old events.
3. `server/geo.js` picks the place, preferring one named in the headline.
4. `server/victims.js` reads the killed and injured numbers from the headline.
5. `server/merge.js` joins reports of the same event into one dot, and `server/store.js` saves them.

| Address | Returns |
|---|---|
| `/api/incidents?hours=24` | all incidents in that period |
| `/api/incidents/:id` | one incident with its news links |
| `/api/alerts?after=ID&group=&country=&minKilled=` | incidents newer than ID |
| `/api/export.csv?hours=168&country=India&category=riot` | a spreadsheet file |
| `/api/health` | when each source last worked |

Run the tests with `npm test`.

## Limits

The system reads headlines with rules, not people. Some dots will be wrong, misplaced, duplicated or missing, especially for non-English news. Numbers are what the press reported. Do not use it for emergency decisions, and check the linked articles before publishing anything from it.

Heavy public traffic needs a paid map tile provider, because OpenStreetMap's free tiles are for light use. Change the address in `web/app.js` and in the security header in `server/app.js`.
