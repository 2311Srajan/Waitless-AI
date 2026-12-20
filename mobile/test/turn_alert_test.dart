import 'package:flutter_test/flutter_test.dart';
import 'package:waitless/data/place.dart';
import 'package:waitless/data/turn_alerts.dart';
import 'package:waitless/main.dart';

import 'app_test.dart' show FakeApi, twoPlaces;

class FakeAlerts implements TurnAlerts {
  TurnAlert? alert;
  AlertResult answer = AlertResult.set;
  late void Function(String placeId) open;

  @override
  Future<TurnAlert?> current() async => alert;

  @override
  Future<AlertResult> set(Place place) async {
    if (answer == AlertResult.set) {
      alert = TurnAlert(placeId: place.id, at: DateTime(2026, 12, 20, 16, 35));
    }
    return answer;
  }

  @override
  Future<void> cancel() async => alert = null;

  @override
  Future<void> onOpen(void Function(String placeId) open) async =>
      this.open = open;
}

void main() {
  late FakeApi api;
  late FakeAlerts alerts;
  setUp(() {
    api = FakeApi();
    alerts = FakeAlerts();
  });

  Future<void> openAiims(WidgetTester tester) async {
    await tester.pumpWidget(WaitlessApp(api: api, alerts: alerts));
    api.succeed();
    await tester.pumpAndSettle();
    await tester.tap(find.text('AIIMS'));
    await tester.pumpAndSettle();
  }

  test('rings at the early end of the wait, and never at once', () {
    expect(ringAfter(twoPlaces[0]), const Duration(minutes: 5));
    const empty = Place(
        id: 'c',
        name: 'Bank',
        category: 'Bank',
        city: 'Indore',
        peopleAhead: 0,
        serviceMinutes: 4);
    expect(ringAfter(empty), const Duration(minutes: 1));
  });

  testWidgets('sets an alert, shows its time and cancels it', (tester) async {
    await openAiims(tester);
    await tester.tap(find.text('Ring me near my turn'));
    await tester.pumpAndSettle();
    expect(find.text('Your phone will ring at 4:35 PM.'), findsOneWidget);

    await tester.tap(find.text('Cancel alert'));
    await tester.pumpAndSettle();
    expect(alerts.alert, isNull);
    expect(find.text('Ring me near my turn'), findsOneWidget);
  });

  testWidgets('says why when the phone does not allow alerts', (tester) async {
    alerts.answer = AlertResult.notificationsOff;
    await openAiims(tester);
    await tester.tap(find.text('Ring me near my turn'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Notifications are off'), findsOneWidget);
    expect(find.textContaining('will ring at'), findsNothing);
  });

  testWidgets('warns before replacing an alert for another place',
      (tester) async {
    alerts.alert = TurnAlert(placeId: 'b', at: DateTime(2026, 12, 20, 17));
    await openAiims(tester);
    expect(find.textContaining('replaces the alert'), findsOneWidget);
  });

  testWidgets('a tapped alert opens its place once the list has loaded',
      (tester) async {
    await tester.pumpWidget(WaitlessApp(api: api, alerts: alerts));
    alerts.open('b');
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Place not available'), findsNothing);
    api.succeed();
    await tester.pumpAndSettle();
    expect(find.text('Likely wait if you join now'), findsOneWidget);
    expect(find.text('RTO'), findsOneWidget);
  });

  testWidgets('hides the button where alerts are not supported',
      (tester) async {
    await tester.pumpWidget(WaitlessApp(api: api));
    api.succeed();
    await tester.pumpAndSettle();
    await tester.tap(find.text('AIIMS'));
    await tester.pumpAndSettle();
    expect(find.text('Ring me near my turn'), findsNothing);
  });
}
