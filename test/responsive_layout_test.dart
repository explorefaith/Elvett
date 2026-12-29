import 'package:meowpack/core/theme/app_colors.dart';
import 'package:meowpack/core/theme/app_theme.dart';
import 'package:meowpack/ui/screens/auth/auth_screen.dart';
import 'package:meowpack/ui/screens/catalog_list/catalog_list_screen.dart';
import 'package:meowpack/ui/screens/details/details_screen.dart';
import 'package:meowpack/ui/screens/downloads/downloads_screen.dart';
import 'package:meowpack/ui/screens/home/home_screen.dart';
import 'package:meowpack/ui/screens/onboarding_screen.dart';
import 'package:meowpack/ui/screens/profile/profile_screen.dart';
import 'package:meowpack/ui/screens/search/search_screen.dart';
import 'package:meowpack/ui/screens/shell_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/fixtures.dart';

void main() {
  final apps = sampleApps();
  final catalog = FakeCatalog(apps: apps, categories: sampleCategories());

  setUpAll(() async {
    await loadAppFonts();
    await setUpTestServices(catalog: catalog);
  });

  Future<void> pumpScreen(
    WidgetTester tester,
    Widget screen,
    Size size, {
    double textScale = 1.0,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: buildThemeData(),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: screen,
    ));
    await tester.pumpAndSettle();
  }

  final cases = <(Size, double)>[
    (const Size(280, 560), 1.0),
    (const Size(280, 560), 1.6),
    (const Size(320, 640), 1.3),
    (const Size(390, 844), 1.0),
    (const Size(768, 1024), 1.3),
    (const Size(1280, 800), 1.0),
  ];

  for (final (size, scale) in cases) {
    final label = '${size.width.toInt()}x${size.height.toInt()} @${scale}x';

    testWidgets('onboarding stays inside the screen at $label', (tester) async {
      await pumpScreen(tester, const Scaffold(body: OnboardingScreen()), size, textScale: scale);
      expect(tester.takeException(), isNull);
    });

    testWidgets('auth stays inside the screen at $label', (tester) async {
      await pumpScreen(tester, const AuthScreen(), size, textScale: scale);
      expect(tester.takeException(), isNull);
    });

    testWidgets('home stays inside the screen at $label', (tester) async {
      await pumpScreen(tester, const Scaffold(body: HomeScreen()), size, textScale: scale);
      expect(tester.takeException(), isNull);
      final scrollable = find.byType(Scrollable).first;
      for (final title in const [
        'Featured Apps',
        'Browse by Category',
        'Trending Apps',
        "Editor's Picks",
        'Popular Apps',
        'Recommended for You',
        'Recently Published',
        'Most Downloaded',
        'Recently Updated',
      ]) {
        await tester.scrollUntilVisible(find.text(title), 190, scrollable: scrollable, maxScrolls: 160);
        await tester.pump();
        expect(tester.takeException(), isNull, reason: title);
      }
    });

    testWidgets('shell and dock stay inside the screen at $label', (tester) async {
      await pumpScreen(tester, const ShellScreen(), size, textScale: scale);
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Search'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Downloads'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Profile'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });

    testWidgets('search stays inside the screen at $label', (tester) async {
      await pumpScreen(tester, const Scaffold(body: SearchScreen()), size, textScale: scale);
      expect(tester.takeException(), isNull);
    });

    testWidgets('downloads stays inside the screen at $label', (tester) async {
      await pumpScreen(tester, const Scaffold(body: DownloadsScreen()), size, textScale: scale);
      expect(tester.takeException(), isNull);
    });

    testWidgets('profile stays inside the screen at $label', (tester) async {
      await pumpScreen(tester, const Scaffold(body: ProfileScreen()), size, textScale: scale);
      expect(tester.takeException(), isNull);
    });

    testWidgets('listing details stay inside the screen at $label', (tester) async {
      await pumpScreen(tester, DetailsScreen(applicationId: apps.first.id), size, textScale: scale);
      expect(tester.takeException(), isNull);
      final scrollable = find.byType(Scrollable).first;
      for (final title in const ['About this app', 'Developer', 'Compatibility', 'Ratings & reviews', 'Version history']) {
        await tester.scrollUntilVisible(find.text(title), 180, scrollable: scrollable);
        await tester.pump();
        expect(tester.takeException(), isNull, reason: title);
      }
    });

    testWidgets('category list stays inside the screen at $label', (tester) async {
      await pumpScreen(
        tester,
        const CatalogListScreen(title: 'Weather', subtitle: 'Apps for the forecast', sortable: true),
        size,
        textScale: scale,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('page surface uses the sky background at $label', (tester) async {
      await pumpScreen(tester, const Scaffold(body: HomeScreen()), size, textScale: scale);
      final scaffold = tester.widget<Scaffold>(find.byType(Scaffold).first);
      expect(scaffold.backgroundColor ?? buildThemeData().scaffoldBackgroundColor, AppColors.background);
      expect(AppColors.background, const Color(0xFFCFEEFF));
    });
  }
}
