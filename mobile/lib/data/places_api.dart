import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'place.dart';

/// Why a request failed. Each reason gets its own message on screen.
enum ApiFailure { offline, timeout, server, badData }

class ApiException implements Exception {
  const ApiException(this.failure);
  final ApiFailure failure;
}

class PlacesApi {
  PlacesApi({
    http.Client? client,
    this.url = const String.fromEnvironment('API_URL', defaultValue: demoUrl),
    this.timeout = const Duration(seconds: 8),
  }) : _client = client ?? http.Client();

  /// Static demo data with the same shape as the Spring Boot endpoint.
  static const demoUrl =
      'https://2311srajan.github.io/Waitless-AI/api/v1/locations.json';

  final http.Client _client;
  final String url;
  final Duration timeout;

  Future<List<Place>> fetchPlaces() async {
    final http.Response response;
    try {
      response = await _client.get(Uri.parse(url)).timeout(timeout);
    } on TimeoutException {
      throw const ApiException(ApiFailure.timeout);
    } on Exception {
      throw const ApiException(ApiFailure.offline);
    }
    if (response.statusCode != 200) {
      throw const ApiException(ApiFailure.server);
    }
    try {
      final rows = jsonDecode(utf8.decode(response.bodyBytes)) as List<dynamic>;
      return [
        for (final row in rows) Place.fromJson(row as Map<String, dynamic>)
      ];
    } catch (_) {
      // A wrong type throws a TypeError, which is not an Exception.
      throw const ApiException(ApiFailure.badData);
    }
  }
}
