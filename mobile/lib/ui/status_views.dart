import 'package:material_ui/material_ui.dart';

import '../data/places_api.dart';
import 'theme.dart';

extension FailureText on ApiFailure {
  String get title => switch (this) {
        ApiFailure.offline => "Can't connect",
        ApiFailure.timeout => 'This is taking too long',
        ApiFailure.server => 'The service has a problem',
        ApiFailure.badData => "Couldn't read the wait times",
      };
  String get help => switch (this) {
        ApiFailure.offline => 'Check your internet connection, then try again.',
        ApiFailure.timeout => 'Your connection may be slow. Try again.',
        ApiFailure.server => 'It is not your phone. Try again in a minute.',
        ApiFailure.badData => 'We got an unexpected reply. Try again.',
      };
}

/// Full-screen message with one action. Used for errors and empty results.
class MessageView extends StatelessWidget {
  const MessageView({
    super.key,
    required this.icon,
    required this.title,
    required this.help,
    required this.action,
    required this.onAction,
  });

  final IconData icon;
  final String title, help, action;
  final VoidCallback onAction;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 48, color: soft),
            const SizedBox(height: 16),
            Text(title,
                textAlign: TextAlign.center,
                style: text.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            Text(help,
                textAlign: TextAlign.center,
                style: text.bodyLarge?.copyWith(color: soft)),
            const SizedBox(height: 24),
            FilledButton(onPressed: onAction, child: Text(action)),
          ],
        ),
      ),
    );
  }
}

/// Grey shapes in the layout of the real cards, so nothing jumps on arrival.
class LoadingList extends StatefulWidget {
  const LoadingList({super.key});
  @override
  State<LoadingList> createState() => _LoadingListState();
}

class _LoadingListState extends State<LoadingList>
    with SingleTickerProviderStateMixin {
  late final _pulse = AnimationController(
    vsync: this,
    lowerBound: 0.45,
    duration: const Duration(milliseconds: 800),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  Widget _bar(double width, double height) => Container(
        width: width,
        height: height,
        decoration:
            BoxDecoration(color: line, borderRadius: BorderRadius.circular(6)),
      );

  @override
  Widget build(BuildContext context) => Semantics(
        label: 'Loading wait times',
        child: FadeTransition(
          opacity: _pulse,
          child: ListView.separated(
            physics: const NeverScrollableScrollPhysics(),
            padding: const EdgeInsets.all(16),
            itemCount: 6,
            separatorBuilder: (_, __) => const SizedBox(height: 12),
            itemBuilder: (_, __) => Container(
              height: 112,
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                  color: Colors.white, borderRadius: BorderRadius.circular(16)),
              child: Row(children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      _bar(170, 16),
                      const SizedBox(height: 10),
                      _bar(100, 12)
                    ],
                  ),
                ),
                _bar(56, 32),
              ]),
            ),
          ),
        ),
      );
}

/// Shown above the old list when a refresh fails.
class RefreshFailedBar extends StatelessWidget {
  const RefreshFailedBar(
      {super.key, required this.failure, required this.onRetry});
  final ApiFailure failure;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Semantics(
        liveRegion: true,
        child: Container(
          color: const Color(0xFFFFF4DC),
          padding: const EdgeInsets.fromLTRB(16, 4, 8, 4),
          child: Row(children: [
            Expanded(
                child: Text('${failure.title}. Showing earlier wait times.')),
            TextButton(onPressed: onRetry, child: const Text('Retry')),
          ]),
        ),
      );
}
