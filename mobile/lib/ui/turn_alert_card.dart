import 'package:material_ui/material_ui.dart';

import '../data/place.dart';
import '../data/turn_alerts.dart';
import 'theme.dart';

/// Sets, shows and cancels the "My turn" alert for one place.
class TurnAlertCard extends StatefulWidget {
  const TurnAlertCard({super.key, required this.place, required this.alerts});
  final Place place;
  final TurnAlerts alerts;

  @override
  State<TurnAlertCard> createState() => _TurnAlertCardState();
}

class _TurnAlertCardState extends State<TurnAlertCard> {
  TurnAlert? _alert;
  AlertResult? _problem;
  bool _busy = true;

  @override
  void initState() {
    super.initState();
    _run(() async {});
  }

  /// Runs [action], then reads the saved alert again, so the card always shows
  /// what the phone will really do.
  Future<void> _run(Future<void> Function() action) async {
    setState(() => _busy = true);
    await action();
    final alert = await widget.alerts.current();
    if (!mounted) return;
    setState(() {
      _alert = alert;
      _busy = false;
    });
  }

  Future<void> _set() => _run(() async {
        final result = await widget.alerts.set(widget.place);
        _problem = result == AlertResult.set ? null : result;
      });

  @override
  Widget build(BuildContext context) {
    final alert = _alert;
    final here = alert != null && alert.placeId == widget.place.id;
    final problem = switch (_problem) {
      AlertResult.notificationsOff =>
        'Notifications are off for Waitless. Turn them on in phone settings.',
      AlertResult.alarmsOff =>
        'Allow "Alarms & reminders" for Waitless, then tap the button again.',
      _ => null,
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (here) ...[
          Text(
            'Your phone will ring at '
            '${TimeOfDay.fromDateTime(alert.at).format(context)}.',
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
          TextButton(
            onPressed: _busy ? null : () => _run(widget.alerts.cancel),
            child: const Text('Cancel alert'),
          ),
        ] else
          FilledButton.icon(
            onPressed: _busy ? null : _set,
            icon: const Icon(Icons.notifications_active_outlined),
            label: const Text('Ring me near my turn'),
          ),
        if (!here && alert != null)
          const Padding(
            padding: EdgeInsets.only(top: 8),
            child: Text('This replaces the alert you set for another place.',
                style: TextStyle(color: soft)),
          ),
        if (problem != null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(problem,
                style: TextStyle(color: Theme.of(context).colorScheme.error)),
          ),
      ],
    );
  }
}
