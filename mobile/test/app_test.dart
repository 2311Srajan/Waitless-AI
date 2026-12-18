import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:waitless/cubit/places_cubit.dart';
import 'package:waitless/data/place.dart';
import 'package:waitless/data/places_api.dart';
import 'package:waitless/main.dart';
import 'package:waitless/ui/status_views.dart';

/// Each request waits until the test answers it.
class FakeApi extends PlacesApi {
  final requests = <Completer<List<Place>>>[];

  @override
  Future<List<Place>> fetchPlaces() {
    requests.add(Completer());
    return requests.last.future;
  }

  void succeed([List<Place>? places]) =>
      requests.last.complete(places ?? twoPlaces);
  void fail(ApiFailure f) => requests.last.completeError(ApiException(f));
}

const twoPlaces = [
  Place(
      id: 'a',
      name: 'AIIMS',
      category: 'Hospital',
      city: 'Bhopal',
      peopleAhead: 16,
      serviceMinutes: 4,
      counters: 8),
  Place(
      id: 'b',
      name: 'RTO',
      category: 'Government',
      city: 'Indore',
      peopleAhead: 40,
      serviceMinutes: 8,
      counters: 5),
];

void main() {
  late FakeApi api;
  setUp(() => api = FakeApi());

  testWidgets('shows loading, then the places', (tester) async {
    await tester.pumpWidget(WaitlessApp(api: api));
    expect(find.byType(LoadingList), findsOneWidget);
    api.succeed();
    await tester.pumpAndSettle();
    expect(find.text('AIIMS'), findsOneWidget);
    expect(find.text('64 min'), findsOneWidget);
  });

  testWidgets('a failed first load can be retried', (tester) async {
    await tester.pumpWidget(WaitlessApp(api: api));
    api.fail(ApiFailure.offline);
    await tester.pumpAndSettle();
    expect(find.text("Can't connect"), findsOneWidget);

    await tester.tap(find.text('Try again'));
    await tester.pump();
    expect(find.byType(LoadingList), findsOneWidget);
    api.succeed();
    await tester.pumpAndSettle();
    expect(find.text('AIIMS'), findsOneWidget);
  });

  testWidgets('an empty reply gets its own message', (tester) async {
    await tester.pumpWidget(WaitlessApp(api: api));
    api.succeed([]);
    await tester.pumpAndSettle();
    expect(find.text('No places yet'), findsOneWidget);
  });

  testWidgets('a search with no match can be cleared', (tester) async {
    await tester.pumpWidget(WaitlessApp(api: api));
    api.succeed();
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'zzz');
    await tester.pumpAndSettle();
    expect(find.text('No matching places'), findsOneWidget);
    await tester.tap(find.text('Clear filters'));
    await tester.pumpAndSettle();
    expect(find.text('RTO'), findsOneWidget);
  });

  testWidgets('a failed refresh keeps the old list and says so',
      (tester) async {
    await tester.pumpWidget(WaitlessApp(api: api));
    api.succeed();
    await tester.pumpAndSettle();
    await tester.fling(find.text('AIIMS'), const Offset(0, 400), 1000);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(api.requests, hasLength(2));
    api.fail(ApiFailure.timeout);
    await tester.pumpAndSettle();
    expect(find.text('AIIMS'), findsOneWidget);
    expect(find.textContaining('Showing earlier wait times'), findsOneWidget);
  });

  testWidgets('opens a place, and fits large text on a small phone',
      (tester) async {
    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 1.5;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpWidget(WaitlessApp(api: api));
    api.succeed();
    await tester.pumpAndSettle();
    await tester.tap(find.text('AIIMS'));
    await tester.pumpAndSettle();
    expect(find.text('5 to 11 min'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the keyboard stays closed after opening a search result', (
    tester,
  ) async {
    await tester.pumpWidget(WaitlessApp(api: api));
    api.succeed();
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'bhopal');
    await tester.pumpAndSettle();
    await tester.tap(find.text('AIIMS'));
    await tester.pumpAndSettle();
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('bhopal'), findsOneWidget);
    expect(tester.testTextInput.isVisible, isFalse);
  });

  testWidgets('shortest wait sorts the list, and turning it off undoes it',
      (tester) async {
    await tester.pumpWidget(WaitlessApp(api: api));
    api.succeed(twoPlaces.reversed.toList());
    await tester.pumpAndSettle();
    double top(String name) => tester.getTopLeft(find.text(name)).dy;
    expect(top('RTO'), lessThan(top('AIIMS')));

    await tester.tap(find.text('Shortest wait'));
    await tester.pumpAndSettle();
    expect(top('AIIMS'), lessThan(top('RTO')));

    await tester.tap(find.text('Shortest wait'));
    await tester.pumpAndSettle();
    expect(top('RTO'), lessThan(top('AIIMS')));
  });

  test('loads started together send one request', () async {
    final cubit = PlacesCubit(api);
    final both = Future.wait([cubit.load(), cubit.load()]);
    expect(api.requests, hasLength(1));
    api.succeed();
    await both;
    expect(cubit.state, isA<PlacesLoaded>());
    await cubit.close();
  });
}
