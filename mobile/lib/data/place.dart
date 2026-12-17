import 'dart:math' as math;

enum Crowd { low, moderate, high }

/// One queue, as returned by `GET /api/v1/locations`.
class Place {
  const Place({
    required this.id,
    required this.name,
    required this.category,
    required this.city,
    required this.peopleAhead,
    required this.serviceMinutes,
    this.counters = 1,
  });

  final String id, name, category, city;
  final int peopleAhead;
  final double serviceMinutes;
  final int counters;

  /// Throws if a required field is missing or has the wrong type, so bad data
  /// becomes an error screen and never a wrong wait time.
  factory Place.fromJson(Map<String, dynamic> json) {
    final place = Place(
      id: json['id'] as String,
      name: json['name'] as String,
      category: json['category'] as String,
      city: json['city'] as String,
      peopleAhead: json['currentPeople'] as int,
      serviceMinutes: (json['avgServiceMinutes'] as num).toDouble(),
      // The Spring Boot API does not send counters, so assume one.
      counters: json['counters'] as int? ?? 1,
    );
    if (place.peopleAhead < 0 ||
        place.serviceMinutes <= 0 ||
        place.counters < 1) {
      throw const FormatException('Impossible queue values');
    }
    return place;
  }

  /// Average wait: people ahead, shared between the open counters.
  int get waitMinutes => (peopleAhead * serviceMinutes / counters).round();

  /// Service times vary, and the variation grows with the square root of the
  /// queue. 1.28 standard deviations each side covers about 80% of cases.
  int get _spread =>
      (1.28 * math.sqrt(peopleAhead) * serviceMinutes / counters).round();

  int get waitLow => math.max(0, waitMinutes - _spread);
  int get waitHigh => waitMinutes + _spread;

  /// Same limits as the web app: people per open counter.
  Crowd get crowd => switch (peopleAhead / counters) {
        < 3 => Crowd.low,
        < 8 => Crowd.moderate,
        _ => Crowd.high,
      };
}

List<Place> filterPlaces(List<Place> places,
    {String query = '', String? category}) {
  final q = query.trim().toLowerCase();
  return places
      .where((p) => category == null || p.category == category)
      .where((p) => '${p.name} ${p.city}'.toLowerCase().contains(q))
      .toList();
}
