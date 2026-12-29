import 'package:meowpack/core/theme/app_theme.dart';
import 'package:meowpack/data/models/models.dart';
import 'package:meowpack/ui/components/app_card_waves.dart';
import 'package:meowpack/ui/components/app_tile.dart';
import 'package:meowpack/ui/components/discovery_parts.dart';
import 'package:meowpack/ui/screens/home/home_screen.dart';
import 'package:flutter/gestures.dart';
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

  Future<void> pumpHome(WidgetTester tester, Size size) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: buildThemeData(),
      home: const Scaffold(body: HomeScreen()),
    ));
    await tester.pumpAndSettle();
  }

  testWidgets('discovery grid columns follow the responsive breakpoints', (tester) async {
    final cases = <(double, int)>[
      (320, 2),
      (375, 2),
      (430, 2),
      (768, 2),
      (1024, 3),
      (1440, 4),
    ];
    for (final (width, columns) in cases) {
      await pumpHome(tester, Size(width, 900));
      final delegates = tester
          .widgetList<SliverGrid>(find.byType(SliverGrid, skipOffstage: false))
          .map((grid) => grid.gridDelegate)
          .whereType<SliverGridDelegateWithFixedCrossAxisCount>();
      expect(delegates, isNotEmpty, reason: 'width $width');
      for (final delegate in delegates) {
        expect(delegate.crossAxisCount, columns, reason: 'width $width');
        expect(delegate.childAspectRatio, greaterThan(0), reason: 'width $width');
      }
      await tester.scrollUntilVisible(find.text('Recently Updated'), 220, scrollable: find.byType(Scrollable).first);
      await tester.pump();
      expect(tester.takeException(), isNull, reason: 'overflow at $width');
    }
  });

  testWidgets('discovery tiles show ambient art, category badge, stats and contextual badge', (tester) async {
    await pumpHome(tester, const Size(390, 900));
    expect(find.byType(AppCardSurface), findsWidgets);
    expect(find.byType(AppCardWaves), findsWidgets);
    expect(find.byType(AppTypeBadge), findsWidgets);
    expect(find.byType(AppStats), findsWidgets);
    expect(find.byType(ContextBadge), findsWidgets);
    expect(find.text('Sample figures'), findsNothing);
  });

  testWidgets('app tile lifts on hover and still opens on tap', (tester) async {
    var tapped = 0;
    tester.view.physicalSize = const Size(390, 400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: buildThemeData(),
      home: Scaffold(
        body: Center(
          child: SizedBox(
            width: 170,
            height: 190,
            child: AppTile(app: apps.first, onTap: () => tapped += 1),
          ),
        ),
      ),
    ));
    await tester.pumpAndSettle();
    final gesture = await tester.createGesture(kind: PointerDeviceKind.mouse);
    await gesture.addPointer(location: Offset.zero);
    addTearDown(gesture.removePointer);
    await gesture.moveTo(tester.getCenter(find.byType(AppTile)));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await gesture.moveTo(Offset.zero);
    await tester.tap(find.byType(AppTile));
    await tester.pumpAndSettle();
    expect(tapped, 1);
  });

  group('resolveAppBadge', () {
    Application appWith({
      bool editorPick = false,
      String? version = '1.2.3',
      DateTime? published,
      DateTime? updated,
      double rating = 0,
      int ratingCount = 0,
      bool openSource = false,
    }) {
      final payload = appPayload(
        id: 'badge-app',
        name: 'Badge App',
        slug: 'badge-app',
        editorPick: editorPick,
        demoRating: rating,
        demoRatingCount: ratingCount,
        demoDownloads: 0,
        demoFavourites: 0,
      );
      payload['version_name'] = version ?? '';
      payload['github_repo_full_name'] = openSource ? 'example/badge-app' : null;
      payload['tags'] = openSource ? ['open-source'] : <String>[];
      payload['tag_names'] = openSource ? ['Open source'] : <String>[];
      payload['features'] = <String>[];
      payload['published_at'] = (published ?? DateTime(2024, 3, 2)).toIso8601String();
      payload['last_updated_at'] = (updated ?? DateTime(2024, 3, 2)).toIso8601String();
      return Application.fromJson(payload);
    }

    final now = DateTime(2026, 12, 29);

    test('uses editorial metadata before anything else', () {
      final badge = resolveAppBadge(appWith(editorPick: true, openSource: true), now: now);
      expect(badge?.kind, AppBadgeKind.editorsPick);
      expect(badge?.label, "Editor's Pick");
    });

    test('uses section membership only when the section is supplied', () {
      final app = appWith();
      expect(resolveAppBadge(app, section: 'trending', now: now)?.kind, AppBadgeKind.trending);
      expect(resolveAppBadge(app, section: 'popular', now: now)?.kind, AppBadgeKind.popular);
      expect(resolveAppBadge(app, section: 'new', now: now)?.kind, AppBadgeKind.newRelease);
      expect(resolveAppBadge(app, section: 'recently_updated', now: now)?.kind, AppBadgeKind.recentlyUpdated);
      expect(resolveAppBadge(app, now: now)?.kind, AppBadgeKind.version);
    });

    test('detects open source from repository metadata', () {
      expect(resolveAppBadge(appWith(openSource: true), now: now)?.kind, AppBadgeKind.openSource);
    });

    test('marks top rated listings from real rating figures', () {
      final badge = resolveAppBadge(appWith(rating: 4.8, ratingCount: 40), now: now);
      expect(badge?.kind, AppBadgeKind.topRated);
    });

    test('marks newly published listings', () {
      final badge = resolveAppBadge(appWith(published: DateTime(2026, 12, 20)), now: now);
      expect(badge?.kind, AppBadgeKind.newRelease);
    });

    test('marks recently updated listings', () {
      final badge = resolveAppBadge(appWith(updated: DateTime(2026, 12, 20)), now: now);
      expect(badge?.kind, AppBadgeKind.recentlyUpdated);
    });

    test('falls back to the version number and never invents a badge', () {
      final versioned = resolveAppBadge(appWith(version: '2.4.0'), now: now);
      expect(versioned?.kind, AppBadgeKind.version);
      expect(versioned?.label, 'v2.4.0');
      expect(resolveAppBadge(appWith(version: null), now: now), isNull);
    });
  });

  testWidgets('discovery cards stay still when animations are disabled', (tester) async {
    await tester.pumpWidget(MaterialApp(
      theme: buildThemeData(),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(disableAnimations: true),
        child: child!,
      ),
      home: Scaffold(
        body: Center(
          child: SizedBox(
            width: 170,
            height: 190,
            child: AppTile(app: apps.first, onTap: () {}),
          ),
        ),
      ),
    ));
    await tester.pumpAndSettle();
    expect(find.byType(AppCardWaves), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
