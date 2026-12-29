import 'package:flutter/widgets.dart';

/// Shared 4-based spacing scale. Optical one-off nudges stay local; layout
/// rhythm, section gaps and card padding come from these steps.
class AppSpacing {
  const AppSpacing._();

  static const double xxs = 4;
  static const double xs = 8;
  static const double sm = 12;
  static const double md = 16;
  static const double lg = 24;
  static const double xl = 32;

  /// Gap between major sections in a long reading page.
  static const double section = 28;

  static const EdgeInsets pageGutter = EdgeInsets.symmetric(horizontal: md);
  static const EdgeInsets cardPadding = EdgeInsets.all(18);
  static const EdgeInsets rowPadding = EdgeInsets.symmetric(vertical: sm);
}

/// Shared corner radii for surfaces and media. Pills use [pill].
class AppRadius {
  const AppRadius._();

  static const double sm = 12;
  static const double md = 16;
  static const double lg = 20;
  static const double xl = 24;
  static const double xxl = 28;
  static const double pill = 999;
}
