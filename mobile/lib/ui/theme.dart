import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../data/place.dart';

const ink = Color(0xFF0E1220);
const soft = Color(0xFF5A6478);
const line = Color(0xFFDDE3EE);

final appTheme = ThemeData(
  appBarTheme: AppBarTheme(
    systemOverlayStyle: SystemUiOverlayStyle.dark.copyWith(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: const Color(0xFFF5F7FB),
      systemNavigationBarIconBrightness: Brightness.dark,
    ),
  ),
  colorScheme: ColorScheme.fromSeed(
    seedColor: const Color(0xFF2563EB),
    primary: const Color(0xFF2563EB),
    surface: const Color(0xFFF5F7FB),
  ),
);

extension CrowdStyle on Crowd {
  String get label => switch (this) {
        Crowd.low => 'Short queue',
        Crowd.moderate => 'Moderate queue',
        Crowd.high => 'Long queue',
      };
  Color get color => switch (this) {
        Crowd.low => const Color(0xFF047857),
        Crowd.moderate => const Color(0xFF9A4A07),
        Crowd.high => const Color(0xFFC81E1E),
      };
}

IconData categoryIcon(String category) => switch (category) {
      'Hospital' => Icons.local_hospital_outlined,
      'Government' || 'Government Office' => Icons.account_balance_outlined,
      'Bank' => Icons.currency_rupee,
      'Lab' || 'Diagnostic Lab' => Icons.science_outlined,
      'Transport' => Icons.train_outlined,
      _ => Icons.place_outlined,
    };
