import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:waitless/data/place.dart';
import 'package:waitless/data/places_api.dart';

Place place({int people = 16, double minutes = 4, int counters = 8}) => Place(
    id: 'a',
    name: 'AIIMS',
    category: 'Hospital',
    city: 'Bhopal',
    peopleAhead: people,
    serviceMinutes: minutes,
    counters: counters);

PlacesApi api(Future<http.Response> Function(http.Request) reply) => PlacesApi(
    client: MockClient(reply), timeout: const Duration(milliseconds: 20));

Matcher failsWith(ApiFailure f) =>
    throwsA(isA<ApiException>().having((e) => e.failure, 'failure', f));

void main() {
  test('wait shares the queue between counters', () {
    expect(place().waitMinutes, 8);
    expect((place().waitLow, place().waitHigh), (5, 11));
  });

  test('an empty queue has no wait, and the range never goes below zero', () {
    expect((place(people: 0).waitLow, place(people: 0).waitHigh), (0, 0));
    expect(place(people: 1, counters: 1).waitLow, 0);
  });

  test('crowd limits', () {
    expect(place(people: 2, counters: 1).crowd, Crowd.low);
    expect(place(people: 3, counters: 1).crowd, Crowd.moderate);
    expect(place(people: 8, counters: 1).crowd, Crowd.high);
  });

  test('filter matches name or city, ignoring case and spaces', () {
    expect(filterPlaces([place()], query: ' bhopal '), hasLength(1));
    expect(filterPlaces([place()], query: 'aiims', category: 'Bank'), isEmpty);
  });

  test('reads the Spring Boot shape, which has no counters field', () async {
    final places = await api((_) async => http.Response(
        '[{"id":"rto","name":"RTO","category":"Government Office",'
        '"city":"Indore","currentPeople":82,"avgServiceMinutes":7}]',
        200)).fetchPlaces();
    expect(places.single.counters, 1);
    expect(places.single.waitMinutes, 574);
  });

  test('each kind of failure is told apart', () async {
    await expectLater(
        api((_) async => throw http.ClientException('no network'))
            .fetchPlaces(),
        failsWith(ApiFailure.offline));
    await expectLater(
        api((_) => Completer<http.Response>().future).fetchPlaces(),
        failsWith(ApiFailure.timeout));
    await expectLater(api((_) async => http.Response('', 503)).fetchPlaces(),
        failsWith(ApiFailure.server));
    await expectLater(
        api((_) async => http.Response('<html>', 200)).fetchPlaces(),
        failsWith(ApiFailure.badData));
    await expectLater(
        api((_) async => http.Response('[{"id":1}]', 200)).fetchPlaces(),
        failsWith(ApiFailure.badData));
  });
}
