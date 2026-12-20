# Waitless for Android and iPhone (Flutter)

<img src="store/icon-512.png" width="96" alt="Waitless app icon: a glossy white W with a green dot">

See how long the queue is before you go.

![App demo: offline error, retry, loading, results, empty search, details, failed refresh](demo/demo.gif)

[Watch the video](demo/demo.mp4). Recorded on an Android 14 emulator by switching airplane mode on and off. The network is slowed during the first retry so the loading state can be seen. Waiting time is cut.

> The queue numbers are demo data, not a live feed from these places.

## Screen states

| State | What the user sees |
|---|---|
| Loading | Grey cards in the shape of the real ones |
| Error | What went wrong (offline, too slow, server problem, unreadable reply) and **Try again** |
| Empty search | **Clear filters** |
| No places at all | **Check again** |
| Refresh failed | The old list stays, with a bar that says so and **Retry** |

## My turn alert (Android)

**Ring me near my turn** sets an alarm for the early end of the estimated wait. The phone rings with the alarm sound even if the app is closed, goes quiet after a minute and keeps the message. Tapping it opens the place through `waitless://place/<id>`. One alert can wait at a time, and it is set again after a restart.

The time is the estimate from when you set it. It does not follow the queue, and nobody at the place sends it.

## Run it

```bash
flutter pub get
flutter run
flutter test        # 21 tests
```

By default the app reads `docs/api/v1/locations.json` from GitHub Pages. To use the Spring Boot backend from an Android emulator (debug build):

```bash
flutter run --dart-define=API_URL=http://10.0.2.2:8080/api/v1/locations
```

## How it is built

| Part | File |
|---|---|
| Request, 8 second timeout, failure types | `lib/data/places_api.dart` |
| Place, wait range, search filter | `lib/data/place.dart` |
| State: loading, loaded, failed | `lib/cubit/places_cubit.dart` |
| Screens | `lib/ui/` |
| My turn alert: Dart side, Android side | `lib/data/turn_alerts.dart`, `TurnAlert.kt` |

- **One request at a time:** a double tap on Retry joins the request already running.
- **Bad data is an error:** a missing or impossible value shows the error screen, never a wrong wait.
- **Wait range:** people ahead × minutes per person ÷ open counters, give or take 1.28 standard deviations (about 80% of cases, assuming random service times).

## Limits

- The Spring Boot API does not send the number of open counters, so the app assumes one and its waits look long.
- Nothing is saved on the phone. Opening the app offline shows the error screen.
- The app is not in any store. It shows sample numbers next to real place names, so it needs real queue data first.
- Release builds use the debug key until you add `android/key.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`). That file and the key are never committed.
- The iPhone project builds, but it has not been tried on an iPhone.

Built with AI coding tools.
