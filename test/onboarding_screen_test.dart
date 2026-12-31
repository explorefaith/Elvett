import 'dart:ui' show SemanticsAction;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meowpack/core/app_services.dart';
import 'package:meowpack/core/theme/app_theme.dart';
import 'package:meowpack/ui/components/glass_panel.dart';
import 'package:meowpack/ui/components/onboarding_illustration.dart';
import 'package:meowpack/ui/screens/onboarding_screen.dart';
import 'package:meowpack/ui/screens/shell_screen.dart';

import 'support/fixtures.dart';

void main() {
  const titles = ['Quiet, thoughtful picks', 'Verified releases', 'Yours to keep'];

  setUpAll(() async {
    await loadAppFonts();
    await setUpTestServices(catalog: FakeCatalog(apps: sampleApps(), categories: sampleCategories()));
  });

  Future<void> pump(WidgetTester tester, Size size, {double textScale = 1.0}) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    // A fresh key per pump so a re-pump starts from the first slide instead
    // of keeping the previous screen's page and controller position.
    await tester.pumpWidget(MaterialApp(
      theme: buildThemeData(),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: Scaffold(body: OnboardingScreen(key: UniqueKey())),
    ));
    await tester.pumpAndSettle();
  }

  Finder nextIcon() => find.byIcon(Icons.chevron_right_rounded);
  Finder finishIcon() => find.byIcon(Icons.check_rounded);

  Future<void> goToLastPage(WidgetTester tester) async {
    await tester.tap(nextIcon());
    await tester.pumpAndSettle();
    await tester.tap(nextIcon());
    await tester.pumpAndSettle();
  }

  testWidgets('every slide sits straight on the page, without a card', (tester) async {
    await pump(tester, const Size(390, 844));

    for (var page = 0; page < titles.length; page++) {
      final title = titles[page];
      expect(find.byType(GlassPanel), findsNothing, reason: title);
      expect(find.byType(OnboardingIllustration), findsOneWidget, reason: title);
      expect(find.text(title), findsOneWidget);
      if (page < titles.length - 1) {
        await tester.tap(nextIcon());
        await tester.pumpAndSettle();
      }
    }
  });

  testWidgets('next advances page by page and the last one finishes onboarding', (tester) async {
    await pump(tester, const Size(390, 844));
    expect(find.text(titles.first), findsOneWidget);
    expect(finishIcon(), findsNothing);

    await tester.tap(nextIcon());
    await tester.pumpAndSettle();
    expect(find.text(titles[1]), findsOneWidget);
    expect(find.byType(ShellScreen), findsNothing);

    await tester.tap(nextIcon());
    await tester.pumpAndSettle();
    expect(find.text(titles.last), findsOneWidget);
    expect(nextIcon(), findsNothing);
    expect(finishIcon(), findsOneWidget);
    expect(AppServices.instance.preferences.onboardingCompleted, isFalse);

    await tester.tap(finishIcon());
    await tester.pumpAndSettle();
    expect(AppServices.instance.preferences.onboardingCompleted, isTrue);
    expect(find.byType(OnboardingScreen), findsNothing);
    expect(find.byType(ShellScreen), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('skip finishes onboarding from the first slide', (tester) async {
    await pump(tester, const Size(390, 844));

    await tester.tap(find.text('Skip'));
    await tester.pumpAndSettle();

    expect(AppServices.instance.preferences.onboardingCompleted, isTrue);
    expect(find.byType(OnboardingScreen), findsNothing);
    expect(find.byType(ShellScreen), findsOneWidget);
  });

  testWidgets('the round buttons are labelled for screen readers', (tester) async {
    final semantics = tester.ensureSemantics();
    await pump(tester, const Size(390, 844));

    // Semantics finders walk the live tree, so hidden controls stay hidden.
    final next = find.semantics.byLabel('Next').evaluate().single;
    expect(next.flagsCollection.isButton, isTrue);
    expect(next.getSemanticsData().hasAction(SemanticsAction.tap), isTrue);
    expect(find.semantics.byLabel('Skip'), findsOne);
    expect(find.semantics.byLabel('Get started'), findsNothing);

    await goToLastPage(tester);

    expect(find.semantics.byLabel('Get started'), findsOne);
    // Skip only duplicates the finish button on the last slide.
    expect(find.semantics.byLabel('Skip'), findsNothing);
    expect(find.semantics.byLabel('Next'), findsNothing);
    semantics.dispose();
  });

  testWidgets('illustration, title and next button stay on screen at every size', (tester) async {
    const cases = <(Size, double)>[
      (Size(280, 560), 1.0),
      (Size(280, 560), 1.6),
      (Size(320, 640), 1.3),
      (Size(390, 844), 1.0),
      (Size(768, 1024), 1.3),
      (Size(1280, 800), 1.0),
    ];

    for (final (size, scale) in cases) {
      final label = '${size.width.toInt()}x${size.height.toInt()} @${scale}x';
      await pump(tester, size, textScale: scale);

      for (var page = 0; page < titles.length; page++) {
        final where = '$label, page ${page + 1}';
        expect(tester.takeException(), isNull, reason: where);

        final illustration = tester.getRect(find.byType(OnboardingIllustration));
        final title = tester.getRect(find.text(titles[page]));
        final button = tester.getRect(page < titles.length - 1 ? nextIcon() : finishIcon());
        for (final rect in [illustration, title, button]) {
          expect(rect.left, greaterThanOrEqualTo(0), reason: '$where left');
          expect(rect.top, greaterThanOrEqualTo(0), reason: '$where top');
          expect(rect.right, lessThanOrEqualTo(size.width), reason: '$where right');
          expect(rect.bottom, lessThanOrEqualTo(size.height), reason: '$where bottom');
        }
        // The scene gives way to the text rather than overlapping it.
        expect(illustration.bottom, lessThanOrEqualTo(title.top), reason: where);
        expect(title.bottom, lessThanOrEqualTo(button.top), reason: where);

        if (page < titles.length - 1) {
          await tester.tap(nextIcon());
          await tester.pumpAndSettle();
        }
      }
    }
  });
}
