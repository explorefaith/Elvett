import 'package:cached_network_image/cached_network_image.dart';
import 'package:meowpack/data/models/models.dart';
import 'package:meowpack/ui/components/app_artwork.dart';
import 'package:meowpack/ui/components/app_icon.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/fixtures.dart';

void main() {
  Application appWithGraphic(String? graphic) => Application.fromJson(appPayload(
        id: 'app-art',
        name: 'Artwork',
        featureGraphic: graphic,
      ));

  Future<void> pumpArtwork(WidgetTester tester, Application app) async {
    await tester.pumpWidget(MaterialApp(
      home: Center(
        child: SizedBox(
          width: 300,
          height: 150,
          child: AppArtwork(app: app),
        ),
      ),
    ));
    await tester.pump();
  }

  testWidgets('a custom feature graphic is fitted whole inside the artwork area', (tester) async {
    final app = appWithGraphic('https://example.org/graphics/artwork.png');
    await pumpArtwork(tester, app);
    final images = tester.widgetList<CachedNetworkImage>(find.byType(CachedNetworkImage));
    final artwork = images.where((image) => image.imageUrl == 'https://example.org/graphics/artwork.png');
    expect(artwork, hasLength(1));
    expect(artwork.single.fit, BoxFit.contain);
    expect(find.byType(BackdropFilter), findsNothing);
  });

  testWidgets('the GitHub repository cover is shown, not cropped', (tester) async {
    final app = appWithGraphic('https://opengraph.githubassets.com/1/example/artwork');
    await pumpArtwork(tester, app);
    final images = tester.widgetList<CachedNetworkImage>(find.byType(CachedNetworkImage));
    final artwork = images.where((image) => image.imageUrl.contains('opengraph.githubassets.com'));
    expect(artwork, hasLength(1));
    expect(artwork.single.fit, BoxFit.contain);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a missing graphic falls back to the large icon wash', (tester) async {
    final app = appWithGraphic('');
    await pumpArtwork(tester, app);
    expect(find.byType(AppIcon), findsOneWidget);
    final images = tester.widgetList<CachedNetworkImage>(find.byType(CachedNetworkImage));
    expect(images.where((image) => image.imageUrl.contains('example.org/graphics')), isEmpty);
    expect(tester.takeException(), isNull);
  });
}
