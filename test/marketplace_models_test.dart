import 'package:meowpack/core/utils/formatters.dart';
import 'package:meowpack/data/models/models.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/fixtures.dart';

void main() {
  group('Application.fromJson', () {
    test('keeps real and sample statistics apart and combines them for display', () {
      final app = Application.fromJson(appPayload(
        id: 'app-1',
        name: 'Breezy',
        demoRating: 4.5,
        demoRatingCount: 96,
        demoDownloads: 740,
        demoFavourites: 150,
        ratingAvg: 3.0,
        ratingCount: 4,
        downloadCount: 60,
        favouriteCount: 1,
      ));
      // Real activity is kept exactly as stored.
      expect(app.ratingAverage, 3.0);
      expect(app.ratingCount, 4);
      expect(app.downloadCount, 60);
      // Sample activity is kept in its own fields and flagged as a demo listing.
      expect(app.demoRating, 4.5);
      expect(app.demoRatingCount, 96);
      expect(app.demoDownloads, 740);
      expect(app.demoFavourites, 150);
      expect(app.isDemoListing, isTrue);
      expect(app.hasDemoStats, isTrue);
      // What the listing shows combines both, weighted by count.
      expect(app.displayRating, closeTo((3.0 * 4 + 4.5 * 96) / 100, 0.0001));
      expect(app.displayRatingCount, 100);
      expect(app.displayDownloads, 800);
      expect(app.favouriteCount, 151); // 150 sample favourites plus one real save
      expect(app.listingMeta['stats_source'], 'demo-seed');
    });

    test('reads features, tag labels, release date and media', () {
      final app = Application.fromJson(appPayload(id: 'app-2', name: 'Reader', slug: 'reader'));
      expect(app.features, contains('Hourly forecasts with rain alerts'));
      expect(app.tagNames, ['Open source', 'Weather']);
      expect(app.tags, ['open-source', 'weather']);
      expect(app.releaseDate, DateTime.utc(2026, 10, 1, 10));
      expect(app.displayIcon, 'https://example.org/icons/reader.png');
      expect(app.featureGraphicUrl, 'https://example.org/graphics/reader.png');
      expect(app.abiList, ['arm64-v8a', 'armeabi-v7a']);
      expect(app.hasArtwork, isTrue);
    });

    test('GitHub repository covers count as artwork, blank graphics do not', () {
      final app = Application.fromJson(appPayload(
        id: 'app-2b',
        name: 'Card',
        featureGraphic: 'https://opengraph.githubassets.com/1/example/card',
      ));
      expect(app.hasArtwork, isTrue);
      final plain = Application.fromJson(appPayload(id: 'app-2c', name: 'Plain', featureGraphic: ''));
      expect(plain.hasArtwork, isFalse);
    });

    test('a listing without sample data reports no ratings or downloads', () {
      final json = appPayload(
        id: 'app-3',
        name: 'Fresh',
        demoRating: 0,
        demoRatingCount: 0,
        demoDownloads: 0,
        demoFavourites: 0,
      )..['is_demo_listing'] = false;
      final app = Application.fromJson(json);
      expect(app.hasDemoStats, isFalse);
      expect(app.hasRatings, isFalse);
      expect(app.displayRating, 0);
      expect(app.displayDownloads, 0);
    });

    test('survives a round trip through toJson', () {
      final app = Application.fromJson(appPayload(id: 'app-4', name: 'Roundtrip'));
      final again = Application.fromJson(app.toJson());
      expect(again.id, app.id);
      expect(again.demoDownloads, app.demoDownloads);
      expect(again.demoRating, app.demoRating);
      expect(again.features, app.features);
      expect(again.tagNames, app.tagNames);
      expect(again.favouriteCount, app.favouriteCount);
      expect(again.isDemoListing, app.isDemoListing);
    });
  });

  group('Developer.fromJson', () {
    test('a GitHub profile without an MeowPack account has no user id', () {
      final dev = Developer.fromJson(appPayload(id: 'app-5', name: 'X')['developer'] as Map<String, dynamic>);
      expect(dev.userId, isNull);
      expect(dev.githubUsername, startsWith('dev_'));
      expect(dev.githubProfileUrl, startsWith('https://github.com/'));
      expect(dev.avatarUrl, startsWith('https://avatars.githubusercontent.com/'));
      expect(dev.profileSource, 'github');
    });

    test('an MeowPack account keeps its id', () {
      final dev = Developer.fromJson({'id': 'd1', 'user_id': 'user-9', 'name': 'Faith', 'slug': 'faith'});
      expect(dev.userId, 'user-9');
      expect(dev.profileSource, 'meowpack');
    });
  });

  group('Review.fromJson', () {
    test('sample reviews are flagged and carry their reviewer', () {
      final review = Review.fromJson(reviewPayload(id: 'r1', applicationId: 'app-1', rating: 4, demo: true));
      expect(review.isDemo, isTrue);
      expect(review.verifiedInstall, isFalse);
      expect(review.displayName, 'maya_r');
      expect(review.avatarUrl, startsWith('https://'));
    });

    test('real reviews are not flagged', () {
      final review = Review.fromJson(reviewPayload(id: 'r2', applicationId: 'app-1', rating: 5, demo: false, verified: true));
      expect(review.isDemo, isFalse);
      expect(review.verifiedInstall, isTrue);
      expect(review.displayName, 'Real User');
    });
  });

  group('AppCategory.fromJson', () {
    test('carries the number of published listings', () {
      final category = AppCategory.fromJson({
        'id': '1',
        'slug': 'weather',
        'name': 'Weather',
        'app_type': 'app',
        'app_count': 17,
        'sort_order': 10,
      });
      expect(category.appCount, 17);
    });
  });

  group('formatters', () {
    test('read the way people write them', () {
      expect(androidVersionName(24), '7.0 Nougat');
      expect(androidVersionName(34), '14');
      expect(androidVersionName(99), 'API level 99');
      expect(abiLabel('arm64-v8a'), 'arm64');
      expect(abiLabel('x86_64'), 'x86-64');
      expect(abiLabel('mips'), 'mips');
      expect(shortHash('a' * 64), '${'a' * 10}…${'a' * 8}');
      expect(shortHash('short'), 'short');
    });
  });
}
