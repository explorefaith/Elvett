import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meowpack/core/app_services.dart';
import 'package:meowpack/core/theme/app_theme.dart';
import 'package:meowpack/data/repositories/app_auto_update_service.dart';
import 'package:meowpack/ui/components/glass_panel.dart';
import 'package:meowpack/ui/components/onboarding_illustration.dart';
import 'package:meowpack/ui/screens/onboarding_screen.dart';
import 'package:meowpack/ui/screens/shell_screen.dart';

import 'support/fixtures.dart';

void main() {
  const titles = ['Pick\nBrave', 'Wise\nSteps', 'Stay\nSafe'];
  const colors = [Color(0xFFF6C9CC), Color(0xFFE9F2C6), Color(0xFFFADCC4)];
  const channel = MethodChannel('com.elvett.app/native');
  late List<MethodCall> calls;

  setUpAll(() async {
    await loadAppFonts();
    await setUpTestServices(catalog: FakeCatalog(apps: sampleApps(), categories: sampleCategories()));
  });

  setUp(() async {
    calls = [];
    await AppServices.instance.prefs.remove(AppAutoUpdateService.enabledKey);
    await AppServices.instance.prefs.remove('meowpack_notification_permission_asked');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, (call) async {
      calls.add(call);
      switch (call.method) {
        case 'notificationsEnabled':
          return false;
        case 'requestNotificationPermission':
          return true;
        case 'canInstallPackages':
          return true;
        case 'consumePendingNotificationTaps':
          return <dynamic>[];
        case 'installedVersionCode':
          return null;
      }
      return null;
    });
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, null);
  });

  Future<void> pump(WidgetTester tester, Size size, {double textScale = 1.0}) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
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

  Future<void> tapNext(WidgetTester tester) async {
    await tester.tap(find.text('Next').hitTestable().first);
    await tester.pumpAndSettle();
  }

  Future<void> goToLastPage(WidgetTester tester) async {
    await tapNext(tester);
    await tapNext(tester);
  }

  testWidgets('every slide is a full-screen pastel poster with code-drawn art and no icons', (tester) async {
    await pump(tester, const Size(390, 844));

    for (var page = 0; page < titles.length; page++) {
      final title = titles[page];
      expect(find.text(title), findsOneWidget, reason: title);
      expect(find.byType(OnboardingIllustration), findsOneWidget, reason: title);
      expect(find.byType(GlassPanel), findsNothing, reason: title);
      expect(find.byType(Icon), findsNothing, reason: title);
      expect(
        find.byWidgetPredicate((widget) => widget is ColoredBox && widget.color == colors[page]),
        findsOneWidget,
        reason: title,
      );
      if (page < titles.length - 1) {
        await tapNext(tester);
      }
    }
  });

  testWidgets('next advances page by page; Get started opens permissions and enabling auto-update finishes', (tester) async {
    await pump(tester, const Size(390, 844));
    expect(find.text(titles.first), findsOneWidget);

    await tapNext(tester);
    expect(find.text(titles[1]), findsOneWidget);
    expect(find.byType(ShellScreen), findsNothing);

    await tapNext(tester);
    expect(find.text(titles.last), findsOneWidget);
    expect(find.byType(ShellScreen), findsNothing);

    await tester.tap(find.text('Get started'));
    await tester.pumpAndSettle();
    expect(find.text('Set up your phone'), findsOneWidget);
    expect(find.byType(Icon), findsNothing);

    await tester.tap(find.text('Allow & continue'));
    await tester.pumpAndSettle();
    expect(find.byType(OnboardingScreen), findsNothing);
    expect(find.byType(ShellScreen), findsOneWidget);
    expect(AppServices.instance.preferences.onboardingCompleted, isTrue);
    expect(AppServices.instance.autoUpdates.enabled, isTrue);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Not now on the permission sheet finishes without enabling auto-update', (tester) async {
    await pump(tester, const Size(390, 844));
    await goToLastPage(tester);
    await tester.tap(find.text('Get started'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Not now').hitTestable().last);
    await tester.pumpAndSettle();

    expect(find.byType(OnboardingScreen), findsNothing);
    expect(find.byType(ShellScreen), findsOneWidget);
    expect(AppServices.instance.autoUpdates.enabled, isFalse);
  });

  testWidgets('turning the auto-update switch off skips enabling it', (tester) async {
    await pump(tester, const Size(390, 844));
    await goToLastPage(tester);
    await tester.tap(find.text('Get started'));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const ValueKey('onboarding-auto-update-switch')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Allow & continue'));
    await tester.pumpAndSettle();

    expect(find.byType(ShellScreen), findsOneWidget);
    expect(AppServices.instance.autoUpdates.enabled, isFalse);
  });

  testWidgets('skip finishes onboarding from the first slide', (tester) async {
    await pump(tester, const Size(390, 844));

    await tester.tap(find.text('Skip'));
    await tester.pumpAndSettle();

    expect(AppServices.instance.preferences.onboardingCompleted, isTrue);
    expect(find.byType(OnboardingScreen), findsNothing);
    expect(find.byType(ShellScreen), findsOneWidget);
  });

  testWidgets('tour controls are labelled for screen readers', (tester) async {
    final semantics = tester.ensureSemantics();
    await pump(tester, const Size(390, 844));

    expect(find.semantics.byLabel('Next'), findsOne);
    expect(find.semantics.byLabel('Get started'), findsNothing);

    await goToLastPage(tester);

    expect(find.semantics.byLabel('Get started'), findsOne);
    expect(find.semantics.byLabel('Next'), findsNothing);
    semantics.dispose();
  });

  testWidgets('title, artwork, body and buttons stay on screen at every size', (tester) async {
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
        final button = tester.getRect(find.text(page < titles.length - 1 ? 'Next' : 'Get started'));
        for (final rect in [illustration, title, button]) {
          expect(rect.left, greaterThanOrEqualTo(0), reason: '$where left');
          expect(rect.top, greaterThanOrEqualTo(0), reason: '$where top');
          expect(rect.right, lessThanOrEqualTo(size.width), reason: '$where right');
          expect(rect.bottom, lessThanOrEqualTo(size.height), reason: '$where bottom');
        }
        expect(title.bottom, lessThanOrEqualTo(illustration.top), reason: where);
        expect(illustration.bottom, lessThanOrEqualTo(button.top), reason: where);

        if (page < titles.length - 1) {
          await tapNext(tester);
        }
      }
    }
  });
}
