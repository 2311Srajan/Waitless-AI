import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'cubit/places_cubit.dart';
import 'data/places_api.dart';
import 'ui/places_page.dart';
import 'ui/theme.dart';

void main() => runApp(WaitlessApp(api: PlacesApi()));

class WaitlessApp extends StatelessWidget {
  const WaitlessApp({super.key, required this.api});
  final PlacesApi api;

  @override
  Widget build(BuildContext context) => BlocProvider(
        create: (_) => PlacesCubit(api)..load(),
        child: MaterialApp(
          title: 'Waitless',
          debugShowCheckedModeBanner: false,
          theme: appTheme,
          home: const PlacesPage(),
        ),
      );
}
