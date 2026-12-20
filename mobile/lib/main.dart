import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:material_ui/material_ui.dart';

import 'cubit/places_cubit.dart';
import 'data/places_api.dart';
import 'data/turn_alerts.dart';
import 'ui/place_page.dart';
import 'ui/places_page.dart';
import 'ui/theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final android = !kIsWeb && defaultTargetPlatform == TargetPlatform.android;
  runApp(WaitlessApp(
    api: PlacesApi(),
    alerts: android ? AndroidTurnAlerts() : null,
  ));
}

class WaitlessApp extends StatefulWidget {
  const WaitlessApp({super.key, required this.api, this.alerts});
  final PlacesApi api;

  /// Null where "My turn" alerts are not supported. The button is then hidden.
  final TurnAlerts? alerts;

  @override
  State<WaitlessApp> createState() => _WaitlessAppState();
}

class _WaitlessAppState extends State<WaitlessApp> {
  final _navigator = GlobalKey<NavigatorState>();

  @override
  void initState() {
    super.initState();
    // Wait for the first frame, because the navigator does not exist before it.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      widget.alerts?.onOpen(_openPlace);
    });
  }

  /// Runs when the user taps the alert or opens a waitless://place/ link.
  void _openPlace(String placeId) {
    _navigator.currentState
      ?..popUntil((route) => route.isFirst)
      ..push(
          MaterialPageRoute<void>(builder: (_) => PlacePage(placeId: placeId)));
  }

  @override
  Widget build(BuildContext context) => RepositoryProvider<TurnAlerts?>.value(
        value: widget.alerts,
        child: BlocProvider(
          create: (_) => PlacesCubit(widget.api)..load(),
          child: MaterialApp(
            navigatorKey: _navigator,
            title: 'Waitless',
            debugShowCheckedModeBanner: false,
            theme: appTheme,
            home: const PlacesPage(),
          ),
        ),
      );
}
