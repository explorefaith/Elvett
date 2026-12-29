import 'package:meowpack/core/theme/app_theme.dart';
import 'package:meowpack/ui/screens/details/details_screen.dart';
import 'package:meowpack/ui/screens/home/home_screen.dart';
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

  Future<void> pumpScreen(WidgetTester tester, Widget screen, {Size size = const Size(390, 844)}) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(theme: buildThemeData(), home: screen));
    await tester.pumpAndSettle();
  }

  testWidgets('re-tapping the active dock tab glides back to the top', (tester) async {
    await pumpScreen(tester, const ShellScreen());
    final scrollable = find.byType(Scrollable).first;
    await tester.drag(scrollable, const Offset(0, -700));
    await tester.pumpAndSettle();
    final position = tester.state<ScrollableState>(scrollable).position;
    expect(position.pixels, greaterThan(0));

    await tester.tap(find.text('Discover'));
    await tester.pumpAndSettle();
    expect(position.pixels, 0);
  });

  testWidgets('home keeps its top bar pinned while the feed scrolls', (tester) async {
    await pumpScreen(tester, const Scaffold(body: HomeScreen()));
    final topBefore = tester.getTopLeft(find.text('MeowPack')).dy;
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -700));
    await tester.pumpAndSettle();
    final topAfter = tester.getTopLeft(find.text('MeowPack')).dy;
    expect(topAfter, topBefore);
    expect(tester.takeException(), isNull);
  });

  testWidgets('search keeps the field pinned while results scroll', (tester) async {
    await pumpScreen(tester, const Scaffold(body: SearchScreen()));
    final field = find.byType(TextFormField);
    expect(tester.getTopLeft(field).dy, greaterThan(100));
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -500));
    await tester.pumpAndSettle();
    expect(tester.getTopLeft(field).dy, lessThan(80));
    expect(tester.takeException(), isNull);
  });

  testWidgets('details reveals a sticky install bar once the install card scrolls away', (tester) async {
    await pumpScreen(tester, DetailsScreen(applicationId: apps.first.id));
    final bar = find.byKey(const ValueKey('sticky-action-bar'));
    final guard = find.ancestor(of: bar, matching: find.byType(IgnorePointer)).first;
    expect(tester.widget<IgnorePointer>(guard).ignoring, isTrue);
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -700));
    await tester.pumpAndSettle();
    expect(tester.widget<IgnorePointer>(guard).ignoring, isFalse);
    expect(find.descendant(of: bar, matching: find.text('Install')).hitTestable(), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
