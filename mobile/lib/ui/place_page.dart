import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../cubit/places_cubit.dart';
import '../data/turn_alerts.dart';
import 'status_views.dart';
import 'theme.dart';
import 'turn_alert_card.dart';

/// Reads the place from the cubit by id, so a refresh updates this page too.
class PlacePage extends StatelessWidget {
  const PlacePage({super.key, required this.placeId});
  final String placeId;

  @override
  Widget build(BuildContext context) {
    final cubit = context.read<PlacesCubit>();
    final alerts = context.read<TurnAlerts?>();
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(),
      body: BlocBuilder<PlacesCubit, PlacesState>(
        builder: (context, state) {
          // A tapped alert can open this page before the list has loaded.
          if (state is PlacesLoading) return const LoadingList();
          if (state is PlacesFailed) {
            return MessageView(
              icon: Icons.cloud_off_outlined,
              title: state.failure.title,
              help: state.failure.help,
              action: 'Try again',
              onAction: cubit.load,
            );
          }
          final loaded = state is PlacesLoaded ? state : null;
          final place =
              loaded?.places.where((p) => p.id == placeId).firstOrNull;
          if (place == null) {
            return MessageView(
              icon: Icons.location_off_outlined,
              title: 'Place not available',
              help: 'It is no longer in the list.',
              action: 'Back to places',
              onAction: () => Navigator.of(context).pop(),
            );
          }
          return Column(children: [
            if (loaded?.refreshFailure case final failure?)
              RefreshFailedBar(failure: failure, onRetry: cubit.load),
            Expanded(
              child: RefreshIndicator(
                onRefresh: cubit.load,
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(24, 8, 24, 32),
                  children: [
                    Text(place.name,
                        style: text.headlineSmall
                            ?.copyWith(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 4),
                    Text(place.city,
                        style: text.bodyLarge?.copyWith(color: soft)),
                    const SizedBox(height: 32),
                    Text('${place.waitLow} to ${place.waitHigh} min',
                        style: text.displaySmall
                            ?.copyWith(fontWeight: FontWeight.w800)),
                    const SizedBox(height: 4),
                    Text('Likely wait if you join now', style: text.bodyLarge),
                    const SizedBox(height: 24),
                    if (alerts != null) ...[
                      TurnAlertCard(place: place, alerts: alerts),
                      const SizedBox(height: 24),
                    ],
                    _Fact('Queue', place.crowd.label),
                    _Fact('People ahead', '${place.peopleAhead}'),
                    _Fact('Counters open', '${place.counters}'),
                    _Fact('Time per person',
                        '${place.serviceMinutes.toStringAsFixed(place.serviceMinutes % 1 == 0 ? 0 : 1)} min'),
                    const SizedBox(height: 24),
                    const Text(
                      'This uses demo queue numbers, not a live feed from this place.',
                      style: TextStyle(color: soft),
                    ),
                  ],
                ),
              ),
            ),
          ]);
        },
      ),
    );
  }
}

class _Fact extends StatelessWidget {
  const _Fact(this.label, this.value);
  final String label, value;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(vertical: 14),
        decoration:
            const BoxDecoration(border: Border(top: BorderSide(color: line))),
        child: Row(children: [
          Expanded(child: Text(label, style: const TextStyle(color: soft))),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
        ]),
      );
}
