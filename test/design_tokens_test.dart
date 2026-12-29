import 'dart:math' as math;

import 'package:meowpack/core/theme/app_colors.dart';
import 'package:meowpack/core/theme/app_spacing.dart';
import 'package:meowpack/core/theme/app_theme.dart';
import 'package:meowpack/ui/components/meowpack_mark.dart';
import 'package:meowpack/ui/screens/auth/auth_screen.dart';
import 'package:meowpack/ui/screens/shell_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/fixtures.dart';

double _luminance(Color color) {
  double channel(double value) =>
      value <= 0.03928 ? value / 12.92 : math.pow((value + 0.055) / 1.055, 2.4).toDouble();
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

double _contrast(Color a, Color b) {
  final la = _luminance(a);
  final lb = _luminance(b);
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

void main() {
  final apps = sampleApps();
  final catalog = FakeCatalog(apps: apps, categories: sampleCategories());

  setUpAll(() async {
    await loadAppFonts();
    await setUpTestServices(catalog: catalog);
  });

  test('semantic text and status colours meet WCAG AA contrast', () {
    for (final pair in <(String, Color, Color)>[
      ('textPrimary on surface', AppColors.textPrimary, AppColors.surface),
      ('textSecondary on surface', AppColors.textSecondary, AppColors.surface),
      ('textMuted on surface', AppColors.textMuted, AppColors.surface),
      ('textFaint on surface', AppColors.textFaint, AppColors.surface),
      ('brand on surface', AppColors.brand, AppColors.surface),
      ('success on surface', AppColors.success, AppColors.surface),
      ('warning on surface', AppColors.warning, AppColors.surface),
      ('info on surface', AppColors.info, AppColors.surface),
      ('accent on surface', AppColors.accent, AppColors.surface),
      ('danger on surface', AppColors.danger, AppColors.surface),
      ('success on tint', AppColors.success, AppColors.successSurface),
      ('warning on tint', AppColors.warning, AppColors.warningSurface),
      ('info on tint', AppColors.info, AppColors.infoSurface),
      ('accent on tint', AppColors.accent, AppColors.accentSurface),
      ('neutral on tint', AppColors.neutral, AppColors.neutralSurface),
      ('game accent on tint', AppColors.gameAccent, AppColors.gameAccentSurface),
    ]) {
      final (label, foreground, background) = pair;
      expect(
        _contrast(foreground, background),
        greaterThanOrEqualTo(4.5),
        reason: '$label contrast',
      );
    }
  });

  test('spacing and radius scales stay ordered', () {
    expect(
      [AppSpacing.xxs, AppSpacing.xs, AppSpacing.sm, AppSpacing.md, AppSpacing.lg, AppSpacing.xl],
      [4.0, 8.0, 12.0, 16.0, 24.0, 32.0],
    );
    expect(
      [AppRadius.sm, AppRadius.md, AppRadius.lg, AppRadius.xl, AppRadius.xxl],
      [12.0, 16.0, 20.0, 24.0, 28.0],
    );
  });

  testWidgets('auth heading and form labels share a leading edge', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(theme: buildThemeData(), home: const AuthScreen()));
    await tester.pumpAndSettle();

    final headingX = tester.getTopLeft(find.text('Welcome back')).dx;
    final labelX = tester.getTopLeft(find.text('Email')).dx;
    final logoX = tester.getTopLeft(find.byType(MeowPackMark)).dx;
    expect(headingX, closeTo(labelX, 0.5));
    expect(logoX, closeTo(labelX, 0.5));
    expect(tester.takeException(), isNull);
  });

  testWidgets('keyboard-aware shell hides the dock and keeps search usable', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    addTearDown(tester.view.resetViewInsets);
    await tester.pumpWidget(MaterialApp(theme: buildThemeData(), home: const ShellScreen()));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Search'));
    await tester.pumpAndSettle();
    expect(find.byType(TextFormField), findsOneWidget);

    tester.view.viewInsets = const FakeViewPadding(bottom: 320);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('Discover'), findsNothing);
    expect(tester.getTopLeft(find.byType(TextFormField)).dy, lessThan(120));

    tester.view.resetViewInsets();
    await tester.pumpAndSettle();
    expect(find.text('Discover'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
