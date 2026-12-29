import 'package:flutter/services.dart';

/// Distinct haptic strengths used across MeowPack.
enum HapticLevel { none, selection, light, medium, heavy }

/// Thin wrapper around [HapticFeedback] so every interaction uses a
/// consistent, deliberate haptic instead of an arbitrary system call.
class AppHaptics {
  const AppHaptics._();

  static void fire(HapticLevel level) {
    switch (level) {
      case HapticLevel.none:
        break;
      case HapticLevel.selection:
        HapticFeedback.selectionClick();
      case HapticLevel.light:
        HapticFeedback.lightImpact();
      case HapticLevel.medium:
        HapticFeedback.mediumImpact();
      case HapticLevel.heavy:
        HapticFeedback.heavyImpact();
    }
  }

  static void select() => fire(HapticLevel.selection);
  static void tap() => fire(HapticLevel.light);
  static void primary() => fire(HapticLevel.medium);
  static void success() => fire(HapticLevel.medium);
  static void error() => fire(HapticLevel.heavy);
}
