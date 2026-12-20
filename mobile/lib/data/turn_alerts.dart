import 'dart:math' as math;

import 'package:flutter/services.dart';

import 'place.dart';

/// One alert, set for one place.
class TurnAlert {
  const TurnAlert({required this.placeId, required this.at});
  final String placeId;
  final DateTime at;
}

enum AlertResult { set, notificationsOff, alarmsOff }

/// Rings at the early end of the likely wait, so the user is not called late.
/// A wait that could already be over still gets one minute.
Duration ringAfter(Place place) =>
    Duration(minutes: math.max(1, place.waitLow));

abstract interface class TurnAlerts {
  /// The alert that has not rung yet, or null.
  Future<TurnAlert?> current();

  /// Replaces any alert set before. Only one can wait at a time.
  Future<AlertResult> set(Place place);

  Future<void> cancel();

  /// Calls [open] with a place id for each tapped alert or link, including the
  /// one that started the app.
  Future<void> onOpen(void Function(String placeId) open);
}

/// Talks to MainActivity.kt, which uses AlarmManager. The alert rings even
/// when the app is closed.
class AndroidTurnAlerts implements TurnAlerts {
  static const _channel = MethodChannel('waitless/turn');

  @override
  Future<TurnAlert?> current() async {
    final map = await _channel.invokeMapMethod<String, Object>('current');
    if (map == null) return null;
    return TurnAlert(
      placeId: map['placeId']! as String,
      at: DateTime.fromMillisecondsSinceEpoch(map['at']! as int),
    );
  }

  @override
  Future<AlertResult> set(Place place) async {
    final result = await _channel.invokeMethod<String>('set', {
      'placeId': place.id,
      'name': place.name,
      'at': DateTime.now().add(ringAfter(place)).millisecondsSinceEpoch,
    });
    return AlertResult.values.byName(result!);
  }

  @override
  Future<void> cancel() => _channel.invokeMethod<void>('cancel');

  @override
  Future<void> onOpen(void Function(String placeId) open) async {
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'open') open(call.arguments as String);
    });
    final first = await _channel.invokeMethod<String>('openedWith');
    if (first != null) open(first);
  }
}
