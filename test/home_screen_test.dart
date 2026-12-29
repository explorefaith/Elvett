import 'package:meowpack/core/theme/app_theme.dart';
import 'package:meowpack/ui/components/app_tile.dart';
import 'package:meowpack/ui/components/discovery_parts.dart';
import 'package:meowpack/ui/components/glass_chip.dart';
import 'package:meowpack/ui/screens/catalog_list/catalog_list_screen.dart';
import 'package:meowpack/ui/screens/details/details_screen.dart';
import 'package:meowpack/ui/screens/home/home_screen.dart';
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

  Future<void> pumpHome(WidgetTester tester, Size size, {double textScale = 1.0}) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: buildThemeData(),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: const Scaffold(body: HomeScreen()),
    ));
    await tester.pumpAndSettle();
  }

  const sizes = [Size(320, 640), Size(390, 844), Size(768, 1024), Size(1280, 800)];

  for (final size in sizes) {
    testWidgets('home fills every section at ${size.width.toInt()}x${size.height.toInt()}', (tester) async {
      await pumpHome(tester, size);
      expect(find.text('Featured Apps'), findsOneWidget);
      expect(find.text('Browse by Category'), findsOneWidget);
      expect(tester.takeException(), isNull);

      final scrollable = find.byType(Scrollable).first;
      for (final title in const [
        'Trending Apps',
        "Editor's Picks",
        'Popular Apps',
        'Recommended for You',
        'Recently Published',
        'Most Downloaded',
        'Recently Updated',
      ]) {
        await tester.scrollUntilVisible(find.text(title), 220, scrollable: scrollable);
        await tester.pump();
        expect(find.text(title), findsOneWidget, reason: title);
        expect(tester.takeException(), isNull, reason: 'overflow at $title');
      }
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('tiles show contextual badges instead of sample figures', (tester) async {
    await pumpHome(tester, const Size(390, 900));
    expect(find.text('Sample figures'), findsNothing);
    expect(find.byType(ContextBadge), findsWidgets);
  });

  testWidgets('scrolling surfaces avoid backdrop blur layers', (tester) async {
    await pumpHome(tester, const Size(390, 900));
    expect(find.byType(BackdropFilter), findsNothing);
    expect(find.byType(ImageFiltered), findsNothing);
  });

  testWidgets('the type filter narrows the page to games', (tester) async {
    await pumpHome(tester, const Size(390, 900));
    await tester.tap(find.text('Games'));
    await tester.pumpAndSettle();
    expect(find.text('Featured Apps'), findsOneWidget);
    // Scroll to the grid rows: only game tiles are left, each marked "Game".
    await tester.scrollUntilVisible(find.text("Editor's Picks"), 220, scrollable: find.byType(Scrollable).first);
    await tester.pump();
    await tester.scrollUntilVisible(find.text('Game').first, 200, scrollable: find.byType(Scrollable).first);
    await tester.pump();
    expect(find.text('Game'), findsWidgets);
    expect(find.text('App'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a category card opens that category', (tester) async {
    await pumpHome(tester, const Size(390, 900));
    final scrollable = find.byType(Scrollable).first;
    await tester.scrollUntilVisible(find.text('Weather'), 200, scrollable: scrollable);
    await tester.tap(find.text('Weather'));
    await tester.pumpAndSettle();
    expect(find.byType(CatalogListScreen), findsOneWidget);
    expect(find.text('Listings in Weather'), findsOneWidget);
    // The category list offers its own orderings.
    expect(find.widgetWithText(GlassChip, 'Popular'), findsOneWidget);
    expect(find.widgetWithText(GlassChip, 'Newest'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('"See all" opens the full section', (tester) async {
    await pumpHome(tester, const Size(390, 900));
    await tester.pump();
    // At the top of the page the first "See all" belongs to Featured Apps.
    await tester.tap(find.text('See all').first);
    await tester.pumpAndSettle();
    expect(find.byType(CatalogListScreen), findsOneWidget);
    expect(find.text('Featured Apps'), findsOneWidget);
    expect(find.byType(AppTile), findsWidgets);
  });

  testWidgets('a tile opens its listing', (tester) async {
    await pumpHome(tester, const Size(390, 900));
    await tester.tap(find.text(apps.first.name).first);
    await tester.pumpAndSettle();
    expect(find.byType(DetailsScreen), findsOneWidget);
  });

  testWidgets('large text on a small phone does not overflow', (tester) async {
    await pumpHome(tester, const Size(320, 640), textScale: 1.3);
    expect(tester.takeException(), isNull);
    final scrollable = find.byType(Scrollable).first;
    for (final title in const ["Editor's Picks", 'Most Downloaded', 'Recently Updated']) {
      await tester.scrollUntilVisible(find.text(title), 180, scrollable: scrollable);
      await tester.pump();
      expect(tester.takeException(), isNull, reason: 'overflow at $title');
    }
  });
}
