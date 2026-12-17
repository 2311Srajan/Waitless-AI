import 'package:flutter_bloc/flutter_bloc.dart';

import '../data/place.dart';
import '../data/places_api.dart';

sealed class PlacesState {
  const PlacesState();
}

class PlacesLoading extends PlacesState {
  const PlacesLoading();
}

class PlacesFailed extends PlacesState {
  const PlacesFailed(this.failure);
  final ApiFailure failure;
}

class PlacesLoaded extends PlacesState {
  const PlacesLoaded(this.places, {this.refreshFailure});
  final List<Place> places;

  /// Set when a refresh failed and [places] is the older list.
  final ApiFailure? refreshFailure;
}

class PlacesCubit extends Cubit<PlacesState> {
  PlacesCubit(this._api) : super(const PlacesLoading());

  final PlacesApi _api;
  Future<void>? _running;

  /// Used for the first load, for Retry and for pull to refresh.
  /// Calls made while one is running share it, so double taps send one request.
  Future<void> load() =>
      _running ??= _load().whenComplete(() => _running = null);

  Future<void> _load() async {
    final before = state;
    if (before is! PlacesLoaded) emit(const PlacesLoading());
    PlacesState next;
    try {
      next = PlacesLoaded(await _api.fetchPlaces());
    } on ApiException catch (e) {
      // Keep the list the user already has: old data beats an empty screen.
      next = before is PlacesLoaded
          ? PlacesLoaded(before.places, refreshFailure: e.failure)
          : PlacesFailed(e.failure);
    }
    if (!isClosed) emit(next);
  }
}
