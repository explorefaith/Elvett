import 'package:elvett/core/theme/app_theme.dart';
import 'package:elvett/data/models/models.dart';
import 'package:elvett/ui/components/review_card.dart';
import 'package:elvett/ui/screens/details/details_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/fixtures.dart';

void main() {
  final apps = sampleApps();
  final app = apps.first;
  final reviews = [
    Review.fromJson(reviewPayload(
      id: 'r1',
      applicationId: app.id,
      rating: 5,
      demo: true,
      body: 'The home screen widget is the part I use most.',
    )),
    Review.fromJson(reviewPayload(
      id: 'r2',
      applicationId: app.id,
      rating: 4,
      demo: false,
      verified: true,
      body: 'Reliable for a fortnight now, and the layout is calm.',
    )),
  ];
  final catalog = FakeCatalog(
    apps: apps,
    categories: sampleCategories(),
    related: apps.skip(5).take(4).toList(),
  );
  final reviewSource = FakeReviews({app.id: reviews});

  setUpAll(() async {
    await loadAppFonts();
    await setUpTestServices(catalog: catalog, reviews: reviewSource);
  });

  Future<void> pumpDetails(WidgetTester tester, Size size, {double textScale = 1.0}) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: buildThemeData(),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: DetailsScreen(applicationId: app.id),
    ));
    await tester.pumpAndSettle();
  }

  const sizes = [Size(320, 640), Size(390, 844), Size(768, 1024), Size(1280, 800)];

  for (final size in sizes) {
    testWidgets('listing renders every section at ${size.width.toInt()}x${size.height.toInt()}', (tester) async {
      await pumpDetails(tester, size);
      expect(find.text(app.name), findsWidgets);
      expect(find.text('Sample data'), findsOneWidget);
      expect(tester.takeException(), isNull);

      final scrollable = find.byType(Scrollable).first;
      for (final title in const [
        'About this app',
        'Features',
        'Tags',
        "What's New",
        'Developer',
        'Compatibility',
        'Ratings & reviews',
        'You might also like',
        'Version history',
      ]) {
        await tester.scrollUntilVisible(find.text(title), 200, scrollable: scrollable);
        await tester.pump();
        expect(find.text(title), findsOneWidget, reason: title);
        expect(tester.takeException(), isNull, reason: 'overflow at $title');
      }
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('developer profile shows the GitHub name, avatar and links', (tester) async {
    await pumpDetails(tester, const Size(390, 900));
    expect(find.text('Dev of ${app.name}'), findsWidgets);
    expect(find.text('@dev_weather_app_1'), findsOneWidget);
    expect(find.text(app.developer!.description!), findsOneWidget);
    final scrollable = find.byType(Scrollable).first;
    await tester.scrollUntilVisible(find.text('@dev_weather_app_1'), 200, scrollable: scrollable);
    await tester.pump();
    expect(find.text('@dev_weather_app_1'), findsOneWidget);
    expect(find.text('Dev of ${app.name}'), findsWidgets);
    await tester.scrollUntilVisible(find.text('GitHub profile'), 160, scrollable: scrollable);
    await tester.pump();
    expect(find.text('GitHub profile'), findsOneWidget);
    expect(find.text('Website'), findsWidgets);
  });

  testWidgets('features, tags and release notes come from the listing', (tester) async {
    await pumpDetails(tester, const Size(390, 900));
    final scrollable = find.byType(Scrollable).first;
    await tester.scrollUntilVisible(find.text('Hourly forecasts with rain alerts'), 200, scrollable: scrollable);
    await tester.pump();
    expect(find.text('Hourly forecasts with rain alerts'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Open source'), 160, scrollable: scrollable);
    await tester.pump();
    expect(find.text('Open source'), findsOneWidget);
    await tester.scrollUntilVisible(find.textContaining('Faster forecasts').first, 160, scrollable: scrollable);
    await tester.pump();
    expect(find.textContaining('Faster forecasts'), findsWidgets);
    await tester.scrollUntilVisible(find.text('1.2.3').first, 160, scrollable: scrollable);
    await tester.pump();
    expect(find.text('1.2.3'), findsWidgets);
  });

  testWidgets('sample reviews are labelled and cannot be voted on', (tester) async {
    await pumpDetails(tester, const Size(390, 900));
    final scrollable = find.byType(Scrollable).first;
    await tester.scrollUntilVisible(find.text('Sample review'), 200, scrollable: scrollable);
    await tester.pump();
    await tester.scrollUntilVisible(find.text('Installed'), 120, scrollable: scrollable);
    await tester.pump();
    expect(find.byType(ReviewCard), findsNWidgets(2));
    expect(find.text('Sample review'), findsOneWidget);
    expect(find.textContaining('not written by real users'), findsOneWidget);
    // The sample review never claims an install; the real verified one does.
    expect(find.text('Installed'), findsOneWidget);
    // Only the real review has vote buttons.
    expect(find.byIcon(Icons.thumb_up_outlined), findsOneWidget);
    expect(find.byIcon(Icons.thumb_down_outlined), findsOneWidget);
  });

  testWidgets('large text on a small phone does not overflow', (tester) async {
    await pumpDetails(tester, const Size(320, 640), textScale: 1.3);
    expect(tester.takeException(), isNull);
    final scrollable = find.byType(Scrollable).first;
    for (final title in const ['Features', 'Compatibility', 'Ratings & reviews']) {
      await tester.scrollUntilVisible(find.text(title), 180, scrollable: scrollable);
      await tester.pump();
      expect(tester.takeException(), isNull, reason: 'overflow at $title');
    }
  });
}
