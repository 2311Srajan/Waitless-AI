import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../cubit/places_cubit.dart';
import '../data/place.dart';
import 'place_page.dart';
import 'status_views.dart';
import 'theme.dart';

class PlacesPage extends StatefulWidget {
  const PlacesPage({super.key});
  @override
  State<PlacesPage> createState() => _PlacesPageState();
}

class _PlacesPageState extends State<PlacesPage> {
  final _search = TextEditingController();
  String? _category;
  bool _shortestFirst = false;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _clear() => setState(() {
        _search.clear();
        _category = null;
      });

  @override
  Widget build(BuildContext context) {
    final cubit = context.read<PlacesCubit>();
    return Scaffold(
      appBar: AppBar(
        title: const Text('Waitless',
            style: TextStyle(fontWeight: FontWeight.w800, color: ink)),
        actions: const [
          Padding(
            padding: EdgeInsets.only(right: 16),
            child: Text('Demo data', style: TextStyle(color: soft)),
          ),
        ],
      ),
      body: SafeArea(
        child: BlocBuilder<PlacesCubit, PlacesState>(
          builder: (context, state) => switch (state) {
            PlacesLoading() => const LoadingList(),
            PlacesFailed(:final failure) => MessageView(
                icon: Icons.cloud_off_outlined,
                title: failure.title,
                help: failure.help,
                action: 'Try again',
                onAction: cubit.load,
              ),
            PlacesLoaded(places: []) => MessageView(
                icon: Icons.event_busy_outlined,
                title: 'No places yet',
                help: 'There are no queues to show right now.',
                action: 'Check again',
                onAction: cubit.load,
              ),
            PlacesLoaded() => _loaded(state, cubit),
          },
        ),
      ),
    );
  }

  Widget _loaded(PlacesLoaded state, PlacesCubit cubit) {
    final categories = {for (final p in state.places) p.category};
    final shown =
        filterPlaces(state.places, query: _search.text, category: _category);
    if (_shortestFirst) {
      // filterPlaces returns a new list, so the cubit's list keeps its order.
      shown.sort((a, b) => a.waitMinutes.compareTo(b.waitMinutes));
    }
    return Column(children: [
      if (state.refreshFailure case final failure?)
        RefreshFailedBar(failure: failure, onRetry: cubit.load),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
        child: TextField(
          controller: _search,
          onChanged: (_) => setState(() {}),
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(
            hintText: 'Search place or city',
            prefixIcon: const Icon(Icons.search),
            suffixIcon: _search.text.isEmpty
                ? null
                : IconButton(
                    tooltip: 'Clear search',
                    icon: const Icon(Icons.close),
                    onPressed: () => setState(_search.clear),
                  ),
            filled: true,
            fillColor: Colors.white,
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(color: line),
            ),
          ),
        ),
      ),
      SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: Row(children: [
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: FilterChip(
              label: const Text('Shortest wait'),
              selected: _shortestFirst,
              onSelected: (on) => setState(() => _shortestFirst = on),
            ),
          ),
          for (final c in categories)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: FilterChip(
                label: Text(c),
                selected: _category == c,
                onSelected: (on) => setState(() => _category = on ? c : null),
              ),
            ),
        ]),
      ),
      Expanded(
        child: shown.isEmpty
            ? MessageView(
                icon: Icons.search_off,
                title: 'No matching places',
                help: 'Try another name or city, or clear your filters.',
                action: 'Clear filters',
                onAction: _clear,
              )
            : RefreshIndicator(
                onRefresh: cubit.load,
                child: ListView.separated(
                  physics: const AlwaysScrollableScrollPhysics(),
                  keyboardDismissBehavior:
                      ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                  itemCount: shown.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 12),
                  itemBuilder: (_, i) => PlaceCard(shown[i]),
                ),
              ),
      ),
    ]);
  }
}

class PlaceCard extends StatelessWidget {
  const PlaceCard(this.place, {super.key});
  final Place place;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () {
          // Otherwise the keyboard opens again when the user comes back.
          FocusManager.instance.primaryFocus?.unfocus();
          Navigator.of(context).push(MaterialPageRoute<void>(
              builder: (_) => PlacePage(placeId: place.id)));
        },
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(children: [
            Icon(categoryIcon(place.category), color: soft),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(place.name,
                      style: text.titleMedium
                          ?.copyWith(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(place.city, style: const TextStyle(color: soft)),
                  const SizedBox(height: 4),
                  Text(place.crowd.label,
                      style: TextStyle(color: place.crowd.color)),
                ],
              ),
            ),
            const SizedBox(width: 12),
            Text('${place.waitMinutes} min',
                style: text.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
          ]),
        ),
      ),
    );
  }
}
