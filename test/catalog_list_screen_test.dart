import 'package:meowpack/core/theme/app_theme.dart';
import 'package:meowpack/ui/components/app_tile.dart';
import 'package:meowpack/ui/components/glass_chip.dart';
import 'package:meowpack/ui/screens/catalog_list/catalog_list_screen.dart';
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

  Future<void> pumpScreen(WidgetTester tester, Widget screen, {Size size = const Size(390, 844)}) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(theme: buildThemeData(), home: screen));
    await tester.pumpAndSettle();
  }

  testWidgets('a category list offers orderings and pages through tiles', (tester) async {
    await pumpScreen(
      tester,
      const CatalogListScreen(
        title: 'Weather',
        subtitle: 'Listings in Weather',
        section: 'popular',
        categorySlug: 'weather',
        type: 'app',
        sortable: true,
      ),
    );
    expect(find.text('Weather'), findsOneWidget);
    expect(find.text('Listings in Weather'), findsOneWidget);
    expect(find.widgetWithText(GlassChip, 'Popular'), findsOneWidget);
    expect(find.widgetWithText(GlassChip, 'Newest'), findsOneWidget);
    expect(find.text('Most downloaded'), findsOneWidget);
    expect(find.byType(AppTile), findsWidgets);
    expect(tester.takeException(), isNull);

    await tester.tap(find.text('Newest'));
    await tester.pumpAndSettle();
    expect(find.byType(AppTile), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a section list shows its title and tiles without sort chips', (tester) async {
    await pumpScreen(
      tester,
      const CatalogListScreen(title: 'Trending Apps', subtitle: 'Recently updated', section: 'trending'),
    );
    expect(find.text('Trending Apps'), findsOneWidget);
    expect(find.text('Popular'), findsNothing);
    expect(find.byType(AppTile), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a tag search lists matching apps', (tester) async {
    await pumpScreen(
      tester,
      const CatalogListScreen(title: 'Weather', subtitle: 'Tagged listings', query: 'weather'),
    );
    expect(find.byType(AppTile), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('an empty result says so', (tester) async {
    await pumpScreen(
      tester,
      const CatalogListScreen(title: 'Nothing', subtitle: 'Tagged listings', query: 'no-such-tag-anywhere'),
    );
    expect(find.text('Nothing here yet'), findsOneWidget);
  });

  testWidgets('a list on a small phone at large text does not overflow', (tester) async {
    await pumpScreen(
      tester,
      const CatalogListScreen(
        title: 'Photography',
        subtitle: 'Listings in Photography',
        section: 'new',
        categorySlug: 'photography',
        type: 'app',
        sortable: true,
      ),
      size: const Size(320, 640),
    );
    expect(tester.takeException(), isNull);
  });
}
